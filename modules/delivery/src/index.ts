// Relative Local Imports
import { deliveryRouter } from './routers/delivery.router';
import { DeliveryService } from './services/DeliveryService';
import { DeliveryZoneService } from './services/DeliveryZoneService';
import { GeoService } from './infrastructure/geo.service';
import DynamicLocationPicker from './components/DynamicLocationPicker';

// Interfaces & Types Definition
export interface DeliveryModuleExports {
  router: typeof deliveryRouter;
  services: {
    delivery: typeof DeliveryService;
    zone: typeof DeliveryZoneService;
    geo: typeof GeoService;
  };
  components: {
    locationPicker: typeof DynamicLocationPicker;
  };
}

// Constants & Enums
const MODULE_NAME = '@shop/module-delivery';

// Main Logic Implementation
const DeliveryModule: DeliveryModuleExports = {
  router: deliveryRouter,
  services: {
    delivery: DeliveryService,
    zone: DeliveryZoneService,
    geo: GeoService,
  },
  components: {
    locationPicker: DynamicLocationPicker,
  },
};

// Helper Functions
function getModuleName(): string {
  return MODULE_NAME;
}

// Exports
export { deliveryRouter, DeliveryService, DeliveryZoneService, GeoService, DynamicLocationPicker };
export default DeliveryModule;
export { getModuleName };
