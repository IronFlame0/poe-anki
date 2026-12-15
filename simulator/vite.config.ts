import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';

export default defineConfig({
  root:'simulator',
  publicDir:false,
  plugins:[preact()],
  build:{outDir:'../node_modules/.cache/memoria-simulator'},
  preview:{host:'127.0.0.1',port:18950,strictPort:true},
  server:{host:'127.0.0.1',port:18949,strictPort:true,fs:{allow:['simulator','src','node_modules']}},
});
