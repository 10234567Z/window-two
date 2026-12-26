"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  Fingerprint,
  LockKeyhole,
  ShieldCheck,
} from "lucide-react";
import { formatUnits6 } from "@window-two/ledger";
import { BILL } from "@window-two/ledger/examples";
import { short } from "@window-two/settlement/network";
import { BaySignal } from "@/components/art/BaySignal";
import { CopyButton, Explorer, Notice, PageTitle, Tabs } from "@/components/ui";
import { compact, integer } from "@/lib/human";
import { orderUrl } from "@/lib/paths";
import {
  claimLabels,
  compare,
  examples,
  groups,
  inspect,
  paidBooks,
  type Book,
  type Comparison,
  type Findings,
} from "./orders";
import type { checkReader } from "./reader";
import { useCheck } from "./useCheck";
import styles from "./evidence.module.css";

function receiptTitle(amount: bigint | undefined, first: boolean) {
  if (amount === undefined) return first ? "Enough to pay" : "Just short";
  if (amount === BILL) return "Paid in full";
  return amount === 0n ? "Nothing received" : "Amount differs";
}

export function Receipts() {
  const { result, busy, error, run } = useCheck<Comparison>();
  return (
    <>
      <PageTitle
        section="BSC testnet · No wallet needed"
        title="Did the supplier get paid?"
        action={
          <button
            type="button"
            className="button"
            disabled={!!busy}
            onClick={() => void run(compare)}
          >
            <ShieldCheck size={19} />
            {busy ? "Checking receipts…" : result ? "Verify again" : "Verify both receipts"}
          </button>
        }
      >
        Two buyers each tried to pay 10,000 test tokens (cUSDCMock). Both transactions say “Success”
        because the token processed both requests. Check the receipts to see how much each supplier
        got.
      </PageTitle>
      <div className={styles.pair}>
        {paidBooks.map((key, i) => {
          const { invoice, supplier } = examples[key];
          const verified = result?.[i];
          const outcome = !verified ? "idle" : verified.amount === BILL ? "ship" : "hold";
          return (
            <article key={key} className={styles.ticket} data-outcome={outcome}>
              <div className={styles.face}>
                <div>
                  <div className="label">
                    {invoice} · {key === "main" ? "Friday payment" : "Separate test"}
                  </div>
                  <h2>{receiptTitle(verified?.amount, key === "main")}</h2>
                  <p>
                    {verified ? (
                      <>
                        <strong>{formatUnits6(verified.amount)}</strong> cUSDCMock
                      </>
                    ) : (
                      "Awaiting verification"
                    )}
                  </p>
                </div>
                <BaySignal state={outcome} className={styles.bay} />
              </div>
              <p className={styles.setup}>
                {key === "main"
                  ? "The buyer collected 10,000.000000 from the fund. In a separate step, the buyer used Window Two to pay the supplier."
                  : "This buyer had 9,999.999999. The app blocked the payment. To test the supplier’s receipt, we bypassed the app and asked the token directly."}
              </p>
              <div className={styles.trail}>
                <Explorer id={supplier.hash}>
                  Transfer<span className="srOnly"> for invoice {invoice}</span>
                </Explorer>
                <Explorer id={supplier.request}>
                  Request
                  <span className="srOnly"> to publish the amount for invoice {invoice}</span>
                </Explorer>
                <Explorer id={supplier.disclosure}>
                  Disclosure<span className="srOnly"> for invoice {invoice}</span>
                </Explorer>
              </div>
              <details className={styles.facts}>
                <summary>Receipt details</summary>
                <dl className="details">
                  <div>
                    <dt>Payer</dt>
                    <dd>
                      <Explorer kind="address" id={supplier.from} />
                    </dd>
                  </div>
                  <div>
                    <dt>Supplier</dt>
                    <dd>
                      <Explorer kind="address" id={supplier.to} />
                    </dd>
                  </div>
                  <div>
                    <dt>Transfer</dt>
                    <dd>
                      <Explorer id={supplier.hash} />
                    </dd>
                  </div>
                  {verified && (
                    <>
                      <div>
                        <dt>Block · log</dt>
                        <dd>
                          {integer.format(verified.receipt.block)} · {verified.receipt.logIndex}
                        </dd>
                      </div>
                      <div>
                        <dt>Output handle</dt>
                        <dd>
                          <code>{verified.receipt.handle}</code>
                        </dd>
                      </div>
                      <div>
                        <dt>Disclosed in block</dt>
                        <dd>
                          <Explorer kind="block" id={String(verified.disclosureBlock)}>
                            {integer.format(verified.disclosureBlock)}
                          </Explorer>
                        </dd>
                      </div>
                    </>
                  )}
                </dl>
              </details>
            </article>
          );
        })}
      </div>
      <div className={styles.feedback}>
        <Notice busy={busy} error={error}>
          {result &&
            (result[0].amount === BILL && result[1].amount === 0n
              ? "Both receipts verified. Only the first supplier was paid. The second received zero."
              : "Both receipts verified. Each amount matches the supplier’s public disclosure.")}
        </Notice>
      </div>
    </>
  );
}

function Details({ findings }: { findings: Findings }) {
  const { data, release, inputs, deposits, claims } = findings;
  return (
    <div className={styles.findings}>
      <Notice>
        Order verified at block {integer.format(data.blockNumber)}.{" "}
        {release.total === 0n
          ? "Signed result: zero. Order voided without funding."
          : `Signed result: ${compact(release.total)} shares. ${formatUnits6(data.cash)} USDCMock funded.`}
      </Notice>
      <details open>
        <summary>Encrypted instructions · {inputs.length} of 4</summary>
        <p className="subtle small">
          All four holders submitted encrypted requests. Each request grants direct access to its
          sender, the registrar and the order contract. The other three holders have no direct
          access.
        </p>
        <dl className="details">
          {inputs.map((input, i) => (
            <div key={input.hash}>
              <dt>
                Holder {i + 1} · {input.proofBytes} bytes
              </dt>
              <dd>
                <Explorer id={input.hash} />
              </dd>
            </div>
          ))}
        </dl>
      </details>
      <details>
        <summary>Public result · {compact(release.total)} shares</summary>
        <p className="subtle small">
          The controller accepted the decryption proof for this sealed handle.
        </p>
        <code>{release.release}</code>
        <div className="actions">
          <Explorer id={release.sealHash}>Seal</Explorer>
          <Explorer id={release.dispatchHash}>Dispatch</Explorer>
        </div>
      </details>
      {deposits.length > 0 && (
        <>
          <details>
            <summary>Backing · {deposits.length} installments</summary>
            <p className="subtle small">
              Six events per deposit trace the public cash into the fund, back to the controller and
              into the wrapper. The minted amount stays encrypted.
            </p>
            {deposits.map((item) => (
              <div className={styles.deposit} key={item.hash}>
                <strong>
                  {compact(item.sold)} shares · {formatUnits6(item.cash)} USDCMock
                </strong>
                <Explorer id={item.hash}>Logs {Object.values(item.logIndices).join(", ")}</Explorer>
              </div>
            ))}
          </details>
          <details>
            <summary>Encrypted transfers · {claims.length} claims</summary>
            <p className="subtle small">
              Each claim and token event refer to the same encrypted result. The amount, including
              whether it was zero, cannot be read from these events.
            </p>
            <dl className="details">
              {claims.map((receipt, i) => (
                <div key={receipt.hash}>
                  <dt>{claimLabels[i]}</dt>
                  <dd>
                    <Explorer id={receipt.hash} />
                  </dd>
                </div>
              ))}
            </dl>
          </details>
        </>
      )}
    </div>
  );
}

function Order({ name }: { name: Book }) {
  const ref = examples[name];
  const { busy, result, error, run } = useCheck<Findings>();
  return (
    <>
      <p className="subtle small">
        {name === "concentrated"
          ? "One holder supplied 98% of this test order. The signed zero proves the order was rejected. It doesn’t reveal why."
          : name === "main"
            ? "In the Friday example, the fund paid for some shares first and the rest later. Check both fund payments and the investors’ encrypted claims."
            : "In the shortfall test, the fund paid the group the same totals. A tiny change in one investor’s share left that buyer just short of the invoice."}
      </p>
      <div className={styles.orderLinks}>
        <Link href={orderUrl(ref.creation)} className="plainLink">
          Open order <code>{short(ref.creation)}</code> <ArrowRight size={15} />
        </Link>
        <CopyButton iconOnly text={ref.creation} label="Copy order ID" />
      </div>
      <div className="actions">
        <button
          type="button"
          disabled={!!busy}
          className="button sm"
          onClick={() =>
            void run((client, signal, report) => inspect(client, name, signal, report))
          }
        >
          <ShieldCheck size={17} />
          {busy ? "Checking order…" : result ? "Recheck order" : "Verify order"}
        </button>
        <a
          className="plainLink"
          href={`https://repo.sourcify.dev/97/${ref.controller}`}
          target="_blank"
          rel="noreferrer"
        >
          Controller source <ArrowUpRight size={15} />
        </a>
        <a
          className="plainLink"
          href={`https://repo.sourcify.dev/97/${ref.fund}`}
          target="_blank"
          rel="noreferrer"
        >
          Fund source <ArrowUpRight size={15} />
        </a>
      </div>
      <Notice busy={busy} error={error} />
      {result && <Details findings={result} />}
    </>
  );
}

export function OrderChecks() {
  const [name, setName] = useState<Book>("main");
  return (
    <section className="panel column">
      <div className="label eyebrow">Order history</div>
      <h2>Check the fund order</h2>
      <Tabs label="Test order" items={groups} value={name} onChange={setName} />
      <Order key={name} name={name} />
    </section>
  );
}

export function AccessTest() {
  const { result, busy, error, run } = useCheck<Awaited<ReturnType<typeof checkReader>>>();
  return (
    <section className={`panel column ${styles.access}`}>
      <div className="label eyebrow">Private statement</div>
      <h2>Try an unlisted wallet</h2>
      <p className="subtle">
        Can a stranger see how many shares the first investor offered to sell? Try opening that
        request with a temporary wallet. You don’t need to connect or send a transaction.
      </p>
      <button
        type="button"
        className="button secondary"
        disabled={!!busy}
        onClick={() =>
          void run(async (client, signal, report) => {
            report("Checking direct grants and attempting a private read with a new identity…");
            const { checkReader } = await import("./reader");
            signal.throwIfAborted();
            return checkReader(client, signal);
          })
        }
      >
        <Fingerprint size={18} />
        {busy ? "Checking access…" : result ? "Try another identity" : "Test private access"}
      </button>
      <Notice busy={busy} error={error} />
      {result && (
        <div className={styles.refusal}>
          <strong role="status">
            <LockKeyhole size={18} /> Private read denied
          </strong>
          <p>Temporary reader</p>
          <code>{result.address}</code>
          <p>Reservation handle</p>
          <code>{result.access.reservation}</code>
          <div className="actions">
            <span>
              <Check size={15} /> No direct grant
            </span>
            <Explorer id={result.access.acl} kind="address">
              Zama ACL
            </Explorer>
          </div>
        </div>
      )}
      <p className="small subtle">
        Only an explicit Zama access refusal counts. This checks one identity and one reservation. A
        list of direct permissions cannot rule out delegated access.
      </p>
      <Link className="plainLink" href="/privacy/">
        Test an encrypted instruction <ArrowRight size={16} />
      </Link>
    </section>
  );
}
