import { BasePlugin, IndustryType } from './types';
import { PluginError } from './errors';

export class PluginRegistry {
  private static instance: PluginRegistry;
  private plugins: Map<IndustryType, BasePlugin> = new Map();

  private constructor() {}

  public static getInstance(): PluginRegistry {
    if (!PluginRegistry.instance) {
      PluginRegistry.instance = new PluginRegistry();
    }
    return PluginRegistry.instance;
  }

  public register(plugin: BasePlugin): void {
    if (this.plugins.has(plugin.industry)) {
      return; 
    }
    this.plugins.set(plugin.industry, plugin);
  }

  public has(industry: IndustryType): boolean {
    return this.plugins.has(industry);
  }

  public getPlugin(industry: IndustryType): BasePlugin {
    const plugin = this.plugins.get(industry);
    if (!plugin) {
      throw new PluginError(industry, 'No plugin registered for this industry.');
    }
    return plugin;
  }
}
