import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// SPA build ra thẳng ../wwwroot để ASP.NET serve tĩnh. emptyOutDir=false để giữ file khác trong wwwroot.
export default defineConfig({
  plugins: [react()],
  base: '/',
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (/node_modules[\\/]three[\\/]/.test(id)) return 'three';
          if (id.includes('node_modules')) {
            if (id.includes('react-dom') || id.includes('react-router') || /[/\\]react[/\\]/.test(id)) return 'vendor-react';
            if (id.includes('lucide-react')) return 'vendor-icons';
            if (id.includes('xlsx') || id.includes('exceljs')) return 'vendor-xlsx';
            if (id.includes('jspdf') || id.includes('pdfjs') || id.includes('html2canvas')) return 'vendor-pdf';
            if (id.includes('recharts') || id.includes('chart.js') || id.includes('d3')) return 'vendor-charts';
            return 'vendor-misc';
          }
          if (id.includes('vinacore-ui-kit') || id.includes('vinacore-ui')) return 'vendor-vinacore-ui';
        }
      }
    },
    outDir: '../wwwroot',
    emptyOutDir: false,
    assetsDir: 'assets',
    sourcemap: false
  },
  server: {
    proxy: { '/api': 'http://localhost:5080' }
  }
})
