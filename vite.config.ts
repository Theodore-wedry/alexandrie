import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import {claudeApi} from './server/claude';
export default defineConfig({plugins:[react(),claudeApi()]});
