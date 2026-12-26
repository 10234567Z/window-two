import type { Metadata } from "next";
import { Payments } from "./Payments";
export const metadata: Metadata = { title: "Payments" };

export default function PaymentPage() {
  return <Payments />;
}
