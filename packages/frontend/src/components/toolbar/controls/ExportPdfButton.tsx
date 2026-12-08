import React from 'react';
import { ToolbarButton as Button } from '../../ui/ToolbarPrimitives'; // using ToolbarButton as Button
import { Save } from 'lucide-react';
import { Editor } from '@tiptap/core';

// Load PDF libraries lazily to keep bundle size small
const loadPdfLibraries = async () => {
  const [{ jsPDF }, html2canvasModule] = await Promise.all([
    import('jspdf'),
    import('html2canvas'),
  ]);
  // html2canvas is the default export of the module
  const html2canvas = (html2canvasModule as any).default;
  return { jsPDF: (jsPDF as any).default, html2canvas };
}


export default function ExportPdfButton({ editor }: { editor: Editor }) {
  const handleExport = async () => {
    try {
      const pageEl = document.querySelector('.cw-page') as HTMLElement;
      if (!pageEl) {
        console.error('Page element not found for PDF export');
        return;
      }

      const { jsPDF, html2canvas } = await loadPdfLibraries();

      const canvas = await html2canvas(pageEl, {
        scale: 2,
        useCORS: true,
      });
      const imgData = canvas.toDataURL('image/png');
      const pdf = new jsPDF('p', 'pt', 'a4');

      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = pdf.internal.pageSize.getHeight();
      const imgWidth = canvas.width;
      const imgHeight = canvas.height;
      const ratio = Math.min(pdfWidth / imgWidth, pdfHeight / imgHeight);
      const width = imgWidth * ratio;
      const height = imgHeight * ratio;
      const x = (pdfWidth - width) / 2;
      const y = (pdfHeight - height) / 2;

      pdf.addImage(imgData, 'PNG', x, y, width, height);
      pdf.save('document.pdf');
    } catch (e) {
      console.error('PDF export failed', e);
    }
  };

  return (
    <Button onClick={handleExport} label="Export as PDF" title="Export as PDF" aria-label="Export as PDF">
      <Save className="h-4 w-4" />
    </Button>
  );
}
