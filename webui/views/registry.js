import { newtabView } from './newtab.js';
import { radarView } from './radar.js';
import { hubView } from './hub.js';
import { configView } from './config.js';
import { analyticsView } from './analytics.js';
import { surrogatesView } from './surrogates.js';

/**
 * Single-host modular view registry for `chrome://nulkast`.
 * To add a new built-in NulKast view in the future, create `webui/views/<name>.js`
 * and append it here — zero Chromium C++ router changes required!
 */
export const VIEW_REGISTRY = [
  newtabView,
  radarView,
  hubView,
  configView,
  analyticsView,
  surrogatesView,
];
