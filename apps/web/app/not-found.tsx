import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Logo } from "@/components/ui";

export default function NotFound() {
  return (
    <main className="wrap column" style={{ paddingTop: 64 }}>
      <Logo />
      <div className="sectionHead">
        <div>
          <div className="label eyebrow">404</div>
          <h1>Page not found</h1>
          <p>Open the order or payment from its original transaction hash.</p>
        </div>
      </div>
      <Link href="/" className="button">
        Back to overview <ArrowRight size={18} />
      </Link>
    </main>
  );
}
