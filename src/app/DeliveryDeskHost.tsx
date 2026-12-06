import { defaultConfig, baseContracts, lateContract, DeliveryDesk } from '../features/orders';

export function DeliveryDeskHost() {
  return <DeliveryDesk config={defaultConfig} late={lateContract} initialOrders={baseContracts} />;
}
