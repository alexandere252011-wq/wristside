"use client";

import { Activity, BookOpen, Brain, ForkKnife, House } from "@phosphor-icons/react";
import Link from "next/link";

const items = [
  { href: "/", label: "Home", icon: House, key: "home" },
  { href: "/#health", label: "Health", icon: Activity, key: "health" },
  { href: "/nutrition", label: "Nutrition", icon: ForkKnife, key: "nutrition" },
  { href: "/coach", label: "Coach", icon: Brain, key: "coach" },
  { href: "/school", label: "School", icon: BookOpen, key: "school" },
] as const;

export default function AppNavigation({ active }: { active: "home" | "health" | "nutrition" | "coach" | "school" }) {
  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-4 rounded-[26px] border border-line bg-surface/70 px-4 py-3 shadow-[0_18px_55px_-38px_rgba(0,0,0,.9)] backdrop-blur-xl sm:px-5">
        <Link href="/" className="flex items-center gap-3" aria-label="Wristside home">
          <span className="ws-brand-mark"><Activity size={19} weight="bold" /></span>
          <span className="text-[17px] font-semibold tracking-tight">wristside<span className="text-good">.</span></span>
        </Link>
        <nav aria-label="Main navigation" className="hidden items-center gap-1 md:flex">
          {items.map(({ href, label, icon: Icon, key }) => (
            <Link key={key} href={href} aria-current={active === key ? "page" : undefined} className="ws-nav-link">
              <Icon size={16} /> {label}
            </Link>
          ))}
        </nav>
      </header>
      <nav aria-label="Mobile navigation" className="ws-mobile-nav fixed inset-x-3 bottom-3 z-30 flex rounded-2xl px-2 py-1 md:hidden">
        {items.map(({ href, label, icon: Icon, key }) => (
          <Link key={key} href={href} aria-current={active === key ? "page" : undefined}>
            <Icon size={19} /><span>{label}</span>
          </Link>
        ))}
      </nav>
    </>
  );
}
