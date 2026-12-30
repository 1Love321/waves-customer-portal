// A new home whose satellite picture is older than the house: read the lawn off the county's newer photo instead
// (owner 2026-12-30 "Yes", GATE_COUNTY_PHOTO_LAWN, off by default). The reading only suggests a size. The home keeps
// its 'unobservable' state, so a person still confirms the size before lawn or mosquito is priced.
const sharp = require('sharp');
const logger = require('../logger');
const { countyPhotoLawnLive } = require('../../config/feature-gates');
const { detectStaleImageryTurfConflict } = require('./ai-property-lookup');
const { outerRing } = require('./parcel-gis');
const {
  COUNTY_IMAGERY, countyKey, fetchGeoreferencedAerial, latLngToMercator, mercatorToNorm,
} = require('../roof-imagery-geometry');

const IMAGE_PX = 640;
const EQUATOR_METERS_PER_PX = 156543.03392; // Web Mercator, zoom 0
const MIN_CONFIDENCE = 60;
// The same five views the satellite read gets, so the model sees the same scale lines.
const VIEWS = [['_microCloseB64', 22], ['_ultraCloseB64', 21], ['_superCloseB64', 20], ['_closeB64', 19], ['_wideB64', 18]];

/** The county photo set that can show this home's lawn, or null. A home built in the photo's own year was still dirt. */
function countyPhotoSourceFor(record, aiAnalysis) {
  if (!detectStaleImageryTurfConflict(record, aiAnalysis)) return null;
  const source = COUNTY_IMAGERY[countyKey(record._parcel?.county)];
  const ring = outerRing(record._parcel?.polygon);
  return source && ring?.length >= 4 && Number(record.yearBuilt) < source.year ? source : null;
}

async function outlinedView(photo, ring) {
  const points = ring.map(([lng, lat]) => {
    const { x, y } = latLngToMercator(lat, lng);
    const at = mercatorToNorm(x, y, photo.frame.extent);
    return `${(at.x * IMAGE_PX).toFixed(1)},${(at.y * IMAGE_PX).toFixed(1)}`;
  }).join(' ');
  const outline = `<svg width="${IMAGE_PX}" height="${IMAGE_PX}"><polygon points="${points}" fill="none" stroke="#f00" stroke-width="3"/></svg>`;
  const image = await sharp(photo.buffer).resize(IMAGE_PX, IMAGE_PX, { fit: 'fill' })
    .composite([{ input: Buffer.from(outline) }]).png().toBuffer();
  return image.toString('base64');
}

/** The county photos in the shape the satellite read takes, with the lot line drawn on. Null unless every view came back. */
async function fetchCountyPhotoViews({ lat, lng, record }) {
  const ring = outerRing(record._parcel.polygon);
  const views = await Promise.all(VIEWS.map(async ([slot, zoom]) => {
    const cropMeters = (EQUATOR_METERS_PER_PX * Math.cos((lat * Math.PI) / 180) * IMAGE_PX) / 2 ** zoom;
    const photo = await fetchGeoreferencedAerial(lat, lng, record._parcel.county, { cropMeters, allowFallback: false });
    return photo && [slot, await outlinedView(photo, ring)];
  }));
  return views.every(Boolean) ? { lat, ...Object.fromEntries(views), _parcelOverlayApplied: true } : null;
}

/** Keeps only a reading that shows a finished home with a lawn that fits its lot. */
function lawnFromReading(reading, record, source) {
  const turfSf = Math.round(Number(reading?.estimatedTurfSf));
  const lotSf = Number(record._parcel?.polygonAreaSqft || record.lotSize);
  if (!(turfSf > 0) || !(turfSf < lotSf)) return null;
  if (!(reading.imperviousSurfacePercent > 0) || !(reading.confidenceScore >= MIN_CONFIDENCE)) return null;
  return { turfSf, flown: source.flown || String(source.year), source: source.source, readAt: new Date().toISOString() };
}

/**
 * `readViews` is the lookup's own satellite read. `hasTime` is false when someone is waiting on a deadline (the
 * website's lookup), which never pays for or waits on this read. Never throws: a miss leaves the lot estimate.
 */
async function readCountyPhotoLawn({ record, aiAnalysis, lat, lng, hasTime, readViews }) {
  const source = hasTime && countyPhotoLawnLive() ? countyPhotoSourceFor(record, aiAnalysis) : null;
  if (!source) return undefined;
  try {
    const views = await fetchCountyPhotoViews({ lat, lng, record });
    const lawn = views && lawnFromReading(await readViews(views), record, source);
    logger.info('[county-photo-lawn] read', { county: record._parcel.county, yearBuilt: record.yearBuilt, turfSf: lawn?.turfSf ?? null });
    return lawn || undefined;
  } catch (err) {
    logger.warn('[county-photo-lawn] read failed', { message: err?.message || 'unknown' });
    return undefined;
  }
}

/** What the profile shows: a saved reading, only while the picture still conflicts and the switch is on. */
function suggestedCountyPhotoLawn(staleImageryConflict, aiAnalysis) {
  return staleImageryConflict && countyPhotoLawnLive() ? aiAnalysis?.countyPhotoLawn : undefined;
}

module.exports = { readCountyPhotoLawn, suggestedCountyPhotoLawn };
