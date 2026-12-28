import { Buffer } from 'buffer';
import { registerRootComponent } from 'expo';

// Polyfill Buffer globally for pure-JS Office (DOCX/XLSX/PPTX) export in Hermes.
global.Buffer = global.Buffer || Buffer;

import App from './App';

// registerRootComponent calls AppRegistry.registerComponent('main', () => App);
// It also ensures that whether you load the app in Expo Go or in a native build,
// the environment is set up appropriately
registerRootComponent(App);
