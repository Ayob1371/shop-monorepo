// External Imports
// (None)

// Workspace Internal Imports
import { router } from '@shop/core';
import { authRouter } from '@shop/module-auth';
import { catalogRouter } from '@shop/module-catalog';
import { ordersRouter } from '@shop/module-orders';
import { deliveryRouter } from '@shop/module-delivery';

// Relative Local Imports (For modules not yet fully packaged)
import { inventoryRouter } from '../modules/inventory/router';
import { financeRouter } from '../modules/core-finance/routers/finance.router';
import { financialAccountsRouter } from '../modules/core-finance/routers/financial-accounts.router';
import { accountingMappingsRouter } from '../modules/core-finance/routers/accounting-mappings.router';
import { purchasingRouter } from '../modules/purchasing/routers/purchasing.router';
import { crmRouter } from '../modules/crm/routers/crm.router';
import { analyticsRouter } from '../modules/analytics/routers/analytics.router';
import { paymentsRouter } from '../modules/payments/routers/payments.router';
import { aramRouter } from './aram/aramRouter';

// Main Logic Implementation
export const appRouter = router({
  auth: authRouter,
  catalog: catalogRouter,
  orders: ordersRouter,
  delivery: deliveryRouter,
  inventory: inventoryRouter,
  finance: financeRouter,
  financialAccounts: financialAccountsRouter,
  accountingMappings: accountingMappingsRouter,
  purchasing: purchasingRouter,
  crm: crmRouter,
  analytics: analyticsRouter,
  payments: paymentsRouter,
  aram: aramRouter,
});

// Exports
export type AppRouter = typeof appRouter;
