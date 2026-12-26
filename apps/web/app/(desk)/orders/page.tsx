import type { Metadata } from "next";
import { Orders } from "./Orders";
export const metadata: Metadata = { title: "Orders" };

export default function OrderPage() {
  return <Orders />;
}
