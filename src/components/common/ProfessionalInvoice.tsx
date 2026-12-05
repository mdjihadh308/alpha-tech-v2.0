import { useRef, useState, useEffect, forwardRef, useImperativeHandle } from 'react';
import { Download, Printer } from 'lucide-react';
import { Button } from '@/components/ui';

interface ProfessionalInvoiceProps {
  order: any;
  companyInfo: {
    name: string;
    logo_url: string;
    address: string;
    phone: string;
    email: string;
  };
  language?: 'en' | 'bn';
}

export const ProfessionalInvoice = forwardRef(({ order, companyInfo }: ProfessionalInvoiceProps, ref) => {
  const invoiceRef = useRef<HTMLDivElement>(null);
  const [logoFailed, setLogoFailed] = useState(false);

  useEffect(() => {
    setLogoFailed(false);
  }, [companyInfo.logo_url]);

  const triggerDownload = async () => {
    if (!invoiceRef.current) return;
    try {
      const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
        import('html2canvas'),
        import('jspdf'),
      ]);
      const canvas = await html2canvas(invoiceRef.current, {
        scale: 2,
        useCORS: true,
        logging: false,
        backgroundColor: '#ffffff',
        onclone: (clonedDoc) => {
          const FallbackColor = '#475569';
          const ModernColorRegex = /(oklch|oklab|color-mix)\s*\([^\)]*(\([^\)]*\)[^\)]*)*\)/gi;
          clonedDoc.querySelectorAll('style').forEach(style => {
            style.textContent = (style.textContent || '').replace(ModernColorRegex, FallbackColor);
          });
          clonedDoc.querySelectorAll('*').forEach(el => {
            if (el instanceof HTMLElement) {
              if (el.style.cssText) {
                el.style.cssText = el.style.cssText.replace(ModernColorRegex, FallbackColor);
              }
              const computed = window.getComputedStyle(el);
              if (computed.color.includes('oklch') || computed.color.includes('oklab')) el.style.color = '#000000';
              if (computed.backgroundColor.includes('oklch') || computed.backgroundColor.includes('oklab')) el.style.backgroundColor = '#ffffff';
            }
          });
        }
      });
      const imgData = canvas.toDataURL('image/png');
      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'pt',
        format: 'a4'
      });
      const imgProps = pdf.getImageProperties(imgData);
      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = (imgProps.height * pdfWidth) / imgProps.width;
      pdf.addImage(imgData, 'PNG', 0, 0, pdfWidth, pdfHeight);
      pdf.save(`invoice-${(order.id || 'ORDER').slice(-8).toUpperCase()}.pdf`);
    } catch (err) {
      console.error("PDF generation failed:", err);
    }
  };

  const triggerPrint = () => {
    window.print();
  };

  useImperativeHandle(ref, () => ({
    handleDownload: triggerDownload,
    handlePrint: triggerPrint
  }));

  // Format date safely
  const rawDate = order.createdAt?.toDate ? order.createdAt.toDate() : (order.createdAt ? new Date(order.createdAt) : new Date());
  const orderDate = isNaN(rawDate.getTime()) ? new Date() : rawDate;
  const formattedDate = orderDate.toLocaleDateString('en-GB', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).split('/').reverse().join('-') + ' ' + orderDate.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  }).toLowerCase();

  return (
    <div className="bg-white">
      {/* Action Buttons (Hidden on Print) */}
      <div className="flex justify-end gap-2.5 mb-5 print:hidden">
        <Button
          variant="outline"
          size="sm"
          onClick={triggerPrint}
          leftIcon={<Printer size={15} />}
        >
          Print
        </Button>
        <Button
          variant="secondary"
          size="sm"
          onClick={triggerDownload}
          leftIcon={<Download size={15} />}
        >
          Download
        </Button>
      </div>

      {/* A4 Container */}
      <div 
        ref={invoiceRef}
        id="printable-invoice"
        className="w-full max-w-[210mm] mx-auto bg-white p-[15mm] text-black font-sans shadow-sm print:shadow-none"
        style={{ fontFamily: 'Arial, Helvetica, sans-serif' }}
      >
        {/* Header Section */}
        <div className="flex justify-between items-start mb-6">
          {/* Logo Section */}
          <div className="flex items-center">
             {companyInfo.logo_url && !logoFailed ? (
               <img
                 src={companyInfo.logo_url}
                 alt={companyInfo.name || 'Logo'}
                 className="h-24 w-auto object-contain"
                 referrerPolicy="no-referrer"
                 onError={() => setLogoFailed(true)}
               />
             ) : (
               <div className="px-4 py-3 rounded-lg bg-slate-100 flex items-center justify-center font-extrabold text-slate-700 tracking-wider">
                 {companyInfo.name || 'ALPHA TECH'}
               </div>
             )}
          </div>

          {/* Company Details */}
          <div className="text-right">
            <h1 className="text-[22px] font-black leading-tight" style={{ color: '#000000', fontFamily: 'Arial Black, sans-serif' }}>{(companyInfo.name || 'ALPHA TECH').toUpperCase()}</h1>
            <p className="text-[13px] font-bold leading-tight mt-1">{companyInfo.address}</p>
            <p className="text-[13px] font-bold leading-tight">Mobile: {companyInfo.phone}</p>
            <p className="text-[13px] font-bold leading-tight">Email: {companyInfo.email}</p>
          </div>
        </div>

        {/* Horizontal Line under header */}
        <div className="w-full h-[1.5px] bg-slate-900 mb-6"></div>

        {/* Title */}
        <div className="text-center mb-8">
          <h2 className="text-[20px] font-black uppercase">Quotation</h2>
        </div>

        {/* Customer & Info Section */}
        <div className="flex justify-between items-start mb-8 text-[13px]">
          <div className="space-y-1.5 w-1/2">
            <div className="flex"><span className="font-bold min-w-[130px]">Customer Name:</span> <span>{(order.customer?.firstName ? `${order.customer.firstName} ${order.customer.lastName || ''}` : order.customer?.name || order.customerName || 'N/A').toUpperCase()}</span></div>
            <div className="flex"><span className="font-bold min-w-[130px]">Customer Address:</span> <span className="flex-1 uppercase">{(order.customer?.address || order.shippingAddress?.address || 'N/A')}</span></div>
            <div className="flex"><span className="font-bold min-w-[130px]">Customer Mobile:</span> <span>{order.customer?.phoneNumber || order.customer?.phone || order.shippingAddress?.phone || 'N/A'}</span></div>
          </div>

          <div className="space-y-1.5 text-right w-1/2">
            <div className="flex justify-end"><span className="font-bold mr-2">Created by:</span> <span>{order.processedBy || 'Admin'}</span></div>
            <div className="flex justify-end"><span className="font-bold mr-2">Invoice No.:</span> <span className="font-mono">Q-{(order.id || 'ORDER').slice(-8).toUpperCase()}</span></div>
            <div className="flex justify-end"><span className="font-bold mr-2">Date:</span> <span>{formattedDate}</span></div>
          </div>
        </div>

        {/* Table Section */}
        <div className="mb-0 border-[1.5px] border-slate-900">
          <table className="w-full border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b-[1.5px] border-slate-900 text-[12px] font-black">
                <th className="py-2.5 px-3 border-r border-slate-900 text-center w-12">Sl.</th>
                <th className="py-2.5 px-3 border-r border-slate-900 text-left">Product</th>
                <th className="py-2.5 px-3 border-r border-slate-900 text-center w-16">Qnty</th>
                <th className="py-2.5 px-3 border-r border-slate-900 text-center w-24">Unit</th>
                <th className="py-2.5 px-3 border-r border-slate-900 text-center w-32">Unit Price</th>
                <th className="py-2.5 px-3 text-center w-36">Total</th>
              </tr>
            </thead>
            <tbody>
              {(order.items || []).map((item: any, index: number) => (
                <tr key={item.id || index} className="border-b border-slate-300 text-[13px] font-bold">
                  <td className="py-2.5 px-3 border-r border-slate-900 text-center">{index + 1}</td>
                  <td className="py-2.5 px-3 border-r border-slate-900 uppercase">{(item.name || item.productName || 'N/A')}</td>
                  <td className="py-2.5 px-3 border-r border-slate-900 text-center">{item.quantity || 1}</td>
                  <td className="py-2.5 px-3 border-r border-slate-900 text-center uppercase">{item.unit || 'PCS'}</td>
                  <td className="py-2.5 px-3 border-r border-slate-900 text-center">{(Number(item.price ?? item.unitPrice) || 0).toFixed(2)}</td>
                  <td className="py-2.5 px-3 text-center">{((Number(item.price ?? item.unitPrice) || 0) * (Number(item.quantity) || 1)).toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Totals Section */}
        <div className="flex justify-end mt-0">
          <div className="w-[300px] border-l-[1.5px] border-r-[1.5px] border-b-[1.5px] border-slate-900">
             <div className="flex justify-between py-1.5 px-3 border-b border-slate-300">
                <span className="font-bold text-[13px]">Sub Total:</span>
                <span className="text-[13px] font-bold">{(Number(order.subTotal ?? order.subtotal ?? (Number(order.total || 0) - Number(order.deliveryFee || order.deliveryCharge || 0))) || 0).toFixed(2)}</span>
             </div>
             <div className="flex justify-between py-1.5 px-3 border-b border-slate-300">
                <span className="font-bold text-[13px]">VAT:</span>
                <span className="text-[13px] font-bold">0.00</span>
             </div>
             <div className="flex justify-between py-1.5 px-3 border-b border-slate-300">
                <span className="font-bold text-[13px]">Discount:</span>
                <span className="text-[13px] font-bold">{(Number(order.discount) || 0).toFixed(2)}</span>
             </div>
             <div className="flex justify-between py-1.5 px-3 border-b border-slate-300">
                <span className="font-bold text-[13px]">Delivery Fee:</span>
                <span className="text-[13px] font-bold">{(Number(order.deliveryFee ?? order.deliveryCharge) || 0).toFixed(2)}</span>
             </div>
             <div className="flex justify-between py-2 px-3 bg-slate-50">
                <span className="font-black text-[14px]">Total:</span>
                <span className="font-black text-[14px]">{(Number(order.total) || 0).toFixed(2)}</span>
             </div>
          </div>
        </div>

        {/* Footer info (Optional padding) */}
        <div className="mt-20">
          <p className="text-[10px] text-slate-400 italic">This is a computer generated quotation.</p>
        </div>
      </div>

      <style>{`
        @media print {
          body * {
            visibility: hidden;
          }
          #printable-invoice, #printable-invoice * {
            visibility: visible;
          }
          #printable-invoice {
            position: absolute;
            left: 0;
            top: 0;
            width: 100%;
            margin: 0;
            padding: 10mm;
            box-shadow: none;
          }
          .print-hidden {
            display: none !important;
          }
        }
      `}</style>
    </div>
  );
});

ProfessionalInvoice.displayName = 'ProfessionalInvoice';
