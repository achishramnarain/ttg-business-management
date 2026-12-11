import Image from 'next/image';

export default function Logo({ light = false }: { light?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <Image
        src="/ttg-logo.png"
        alt="TTG mark"
        width={64}
        height={40}
        priority
        unoptimized
        className="h-10 w-16 rounded-lg object-cover"
      />
      <div>
        <span
          className={`block text-base font-bold tracking-tight ${light ? 'text-white' : 'text-navy-900'}`}
        >
          TTG Group
        </span>
        <span className={`block text-[10px] font-medium uppercase tracking-[0.17em] ${light ? 'text-blue-200' : 'text-slate-500'}`}>
          Business connected
        </span>
      </div>
    </div>
  );
}
