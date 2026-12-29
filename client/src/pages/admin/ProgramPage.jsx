// admin-ui-standard: v1
// The Program tab of Schedule: what goes down, by service and month.
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import ProductPhoto from '../../components/ProductPhoto';
import SheetRows, { InfoSheet, OpenRow, RowCard } from '../../components/protocols/SheetRows';
import { Card, CardBody, Tab, TabList, Tabs, UiSurface } from '../../components/ui';
import mock from './programMock.json';

const SERVICES = [['lawn', 'Lawn'], ['tree', 'Trees'], ['pest', 'Pest'], ['mosquito', 'Mosquito']].map(([key, label]) => ({ key, label }));
const thisMonth = () => new Date().toLocaleString('en-US', { month: 'short', timeZone: 'America/New_York' });

const Row = ({ item, onOpen }) => (
  <OpenRow picture={<ProductPhoto url={mock.pics[item.picture].small} size={56} />} name={item.name} note={item.kind} value={item.amount} onOpen={() => onOpen(item)} />
);

function Product({ item, onClose }) {
  return (
    <InfoSheet title={item.name} onClose={onClose}>
      <Card><CardBody className="flex justify-center"><ProductPhoto url={mock.pics[item.picture].large} size={220} /></CardBody></Card>
      <SheetRows title="Rules" lines={item.text.split('; ').map((line) => line && line[0].toUpperCase() + line.slice(1))} />
    </InfoSheet>
  );
}

export default function ProgramPage({ renderHubHeader }) {
  const [params, setParams] = useSearchParams();
  const [open, setOpen] = useState(null);
  const service = SERVICES.find(({ key }) => key === params.get('view'))?.key || 'lawn';
  const visits = mock.visits[service];
  const visit = visits.find(({ key }) => key === params.get('visit')) || visits.find(({ key }) => key === thisMonth()) || visits[0];
  const go = (key, value) => setParams((had) => {
    const next = new URLSearchParams(had);
    next.set(key, value);
    return next;
  }, { replace: true });
  return (
    <UiSurface density="comfortable" className="min-h-full text-14 text-zinc-900 pb-36 md:pb-6">
      {renderHubHeader({ secondarySections: SERVICES, secondaryActiveKey: service, onSecondaryChange: (key) => go('view', key), secondaryAriaLabel: 'Service' })}
      <div className="mx-auto max-w-[720px] space-y-5">
        <Tabs value={visit.key} onValueChange={(key) => go('visit', key)} variant="section">
          <TabList scrollable aria-label="Visit">{visits.map(({ key }) => <Tab key={key} value={key}>{key}</Tab>)}</TabList>
        </Tabs>
        {visit.warning && <p className="m-0 text-16 text-alert-fg">{visit.warning}</p>}
        {visit.main.length > 0 && <RowCard title={visit.mainTitle}>{visit.main.map((item) => <Row key={item.name} item={item} onOpen={setOpen} />)}</RowCard>}
        {visit.groups.length > 0 && <RowCard title={visit.groupTitle}>
          {visit.groups.flatMap(({ title, items }) => items.map((item) => <Row key={title + item.name} item={{ ...item, kind: title }} onOpen={setOpen} />))}
        </RowCard>}
      </div>
      {open && <Product item={open} onClose={() => setOpen(null)} />}
    </UiSurface>
  );
}
