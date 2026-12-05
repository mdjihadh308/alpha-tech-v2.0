import { useState, useEffect } from 'react';
import {
  BarChart3,
  CreditCard,
  Receipt,
  ShoppingBag,
  User,
  AlertTriangle,
} from 'lucide-react';
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import { apiFetch } from '@/lib/apiClient';
import { mapDashboardStats } from '@/lib/mappers';
import SafeImage from '@/components/common/SafeImage';
import { Badge, EmptyState } from '@/components/ui';

export function AnalyticsManager() {
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState({
    sales: 0,
    orders: 0,
    products: 0,
    customers: 0,
    lowStockProducts: [] as any[],
    salesTrend: [] as { name: string; sales: number }[],
  });

  useEffect(() => {
    let active = true;
    apiFetch('/api/dashboard/stats')
      .then((res) => {
        if (active && res?.success && res.data) {
          setData(mapDashboardStats(res.data));
        }
      })
      .catch((err) => {
        console.error('[AnalyticsManager] Failed to load dashboard stats:', err);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const avgOrder = data.orders > 0 ? Math.round(data.sales / data.orders) : 0;

  return (
    <div className="space-y-6 font-sans">
      <div className="admin-panel-card">
        <h3 className="font-display text-2xl font-extrabold text-[#0F172A] flex items-center gap-2.5">
          <BarChart3 className="text-[#2563EB]" size={24} />
          Analytics & Revenue Performance
        </h3>
        <p className="text-xs font-semibold text-slate-500 mt-1">
          Live SQL metrics from orders, inventory & customer accounts
        </p>
      </div>

      {loading ? (
        <div className="admin-panel-card py-12 text-center text-sm font-semibold text-slate-500">
          Loading analytics...
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
            <MetricCard label="Total Revenue" value={`৳${data.sales.toLocaleString()}`} icon={<CreditCard size={18} />} color="text-emerald-600" />
            <MetricCard label="Avg Order Value" value={`৳${avgOrder.toLocaleString()}`} icon={<Receipt size={18} />} color="text-[#2563EB]" />
            <MetricCard label="Active Products" value={String(data.products)} icon={<ShoppingBag size={18} />} color="text-amber-600" />
            <MetricCard label="Registered Users" value={String(data.customers)} icon={<User size={18} />} color="text-indigo-600" />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 sm:gap-6">
            <div className="admin-panel-card">
              <h4 className="font-display text-base font-bold text-[#0F172A] mb-5">7-Day Sales Trend (৳)</h4>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={data.salesTrend}>
                    <defs>
                      <linearGradient id="analyticsSalesGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#2563EB" stopOpacity={0.2} />
                        <stop offset="95%" stopColor="#2563EB" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                    <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: '#94a3b8' }} />
                    <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: '#94a3b8' }} />
                    <Tooltip
                      contentStyle={{ backgroundColor: '#0F172A', borderRadius: '12px', border: 'none', color: '#fff', fontSize: '12px' }}
                    />
                    <Area type="monotone" dataKey="sales" stroke="#2563EB" strokeWidth={3} fill="url(#analyticsSalesGrad)" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="admin-panel-card">
              <h4 className="font-display text-base font-bold text-[#0F172A] mb-5">Daily Revenue Breakdown</h4>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.salesTrend}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                    <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: '#94a3b8' }} />
                    <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: '#94a3b8' }} />
                    <Tooltip
                      contentStyle={{ backgroundColor: '#0F172A', borderRadius: '12px', border: 'none', color: '#fff', fontSize: '12px' }}
                    />
                    <Bar dataKey="sales" fill="#2563EB" radius={[8, 8, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          <div className="admin-panel-card space-y-4">
            <h4 className="font-display text-base font-bold text-[#0F172A] flex items-center gap-2">
              <AlertTriangle className="text-amber-500" size={18} /> Low Stock Inventory Watchlist
            </h4>
            {data.lowStockProducts.length === 0 ? (
              <EmptyState
                title="Healthy Stock Levels"
                description="All products are above their low-stock threshold."
              />
            ) : (
              <div className="divide-y divide-slate-100">
                {data.lowStockProducts.map((item) => (
                  <div key={item.id} className="py-3 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3 min-w-0">
                      <SafeImage
                        src={item.image}
                        alt={item.name}
                        className="w-10 h-10 object-contain rounded-xl bg-slate-50 p-1 border border-slate-100 shrink-0"
                        fallbackClassName="w-10 h-10 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-center text-slate-300 shrink-0"
                        fallbackIconSize={18}
                      />
                      <div className="min-w-0">
                        <p className="font-bold text-sm text-[#0F172A] truncate">{item.name}</p>
                        <p className="text-xs text-slate-500 tabular-nums">
                          SKU: {item.sku} • ৳{Number(item.price || 0).toLocaleString()} • Stock: {Number(item.stock_qty ?? item.stock ?? 0)} · Reserved: {Number(item.reserved_qty ?? 0)}
                        </p>
                      </div>
                    </div>
                    <Badge variant="warning" pill>
                      {Number(item.available_qty ?? item.stock ?? 0)} avail
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function MetricCard({ label, value, icon, color }: { label: string; value: string; icon: any; color: string }) {
  return (
    <div className="admin-panel-card">
      <div className={`w-10 h-10 rounded-xl bg-slate-50 border border-slate-100 ${color} flex items-center justify-center mb-3`}>
        {icon}
      </div>
      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">{label}</p>
      <p className="text-2xl font-extrabold text-[#0F172A] mt-1 tabular-nums">{value}</p>
    </div>
  );
}
