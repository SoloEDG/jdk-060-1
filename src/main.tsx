import React from 'react';
import { createRoot } from 'react-dom/client';
import { Workshop } from './app/Workshop';
import { DeliveryDeskHost } from './app/DeliveryDeskHost';
import './styles.css';
import './features/orders/ui/orders.css';

const root = document.getElementById('root');
if (!root) throw new Error('Missing root node');

function App() {
  const [view, setView] = React.useState<'workshop' | 'desk'>('desk');
  return <>
    <nav className="view-switch" aria-label="印坊视图">
      <button type="button" aria-pressed={view === 'workshop'} onClick={() => setView('workshop')}>排版印坊</button>
      <button type="button" aria-pressed={view === 'desk'} onClick={() => setView('desk')}>交单台</button>
    </nav>
    {view === 'workshop' ? <Workshop /> : <DeliveryDeskHost />}
  </>;
}

createRoot(root).render(<React.StrictMode><App /></React.StrictMode>);
