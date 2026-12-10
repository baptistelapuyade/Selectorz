import { Suspense } from "react";
import { connection } from "next/server";
import { Harness } from "./harness";

async function Load({ searchParams }: { searchParams: Promise<{ v?: string }> }) {
  await connection();
  const { v } = await searchParams;
  return <Harness v={v ?? "invite"} />;
}
export default function Page(props: { searchParams: Promise<{ v?: string }> }) {
  return <Suspense><Load {...props} /></Suspense>;
}
