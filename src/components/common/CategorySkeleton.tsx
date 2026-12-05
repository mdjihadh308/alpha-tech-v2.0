import { motion } from 'motion/react';

export default function CategorySkeleton() {
  return (
    <div className="flex flex-col items-center">
      <div className="relative w-full aspect-square mb-4 bg-slate-50 rounded-full overflow-hidden">
        <Shimmer />
      </div>
      <div className="relative h-3 bg-slate-50 rounded w-16 overflow-hidden">
        <Shimmer />
      </div>
    </div>
  );
}

function Shimmer() {
  return (
    <motion.div
      initial={{ x: '-100%' }}
      animate={{ x: '100%' }}
      transition={{
        repeat: Infinity,
        duration: 1.5,
        ease: "linear",
      }}
      className="absolute inset-0 bg-gradient-to-r from-transparent via-white/20 to-transparent -skew-x-12"
    />
  );
}
