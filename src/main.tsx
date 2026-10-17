import {createRoot} from 'react-dom/client';
import '@fontsource/geist/400.css';import '@fontsource/geist/500.css';import '@fontsource/geist/600.css';import '@fontsource/geist-mono/400.css';
import './style.css';
import './workspace-v2.css';
import './features.css';
import './mobile.css';
import {App} from './App';
import {startTelemetry} from './lib/telemetry';

createRoot(document.getElementById('root')!).render(<App/>);
// Mesure d’audience agrégée, sans cookie de suivi ni donnée personnelle (voir src/lib/telemetry.ts).
startTelemetry();
