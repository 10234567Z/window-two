import { useEffect, useState } from "react";
import { LockKeyhole } from "lucide-react";
import { type Snapshot, INVENTORY, MAX_CASH, validateFunding } from "@window-two/settlement";
import { type Action } from "@window-two/settlement/transactions";
import { funding } from "@window-two/settlement/token";
import { formatUnits6, parseUnits6 } from "@window-two/ledger";
import { useDesk } from "@/components/Desk";
import { Notice } from "@/components/ui";
import { message, compact } from "@/lib/human";
import styles from "./orders.module.css";

type Control = { data: Snapshot; disabled: boolean; submit: (action: Action) => Promise<void> };
type Props = Control & { slot: number; registrar: boolean };
export function NextAction(props: Props) {
  const { account } = useDesk();
  const { data, slot, registrar, disabled, submit } = props;
  if (data.canExpire)
    return (
      <Step
        name="Return reservations"
        description="The dispatch deadline has passed. Anyone can close this order and restore the reserved shares."
        kind="expire"
        {...props}
      />
    );
  switch (data.phase) {
    case "Intake":
      if (data.submitted.every(Boolean))
        return (
          <Step
            name="Seal order"
            description="Check the encrypted requests against the group rules. Anyone can then decrypt the result at any time: the qualifying total or zero. This access is permanent."
            kind="seal"
            {...props}
          />
        );
      if (slot >= 0 && !data.submitted[slot])
        return <Reserve data={data} disabled={disabled} submit={submit} />;
      return (
        <Info title="Waiting for instructions">
          Before the order can go to the fund, all four holders must say how many shares to sell.
          Anyone sitting out must submit zero.
        </Info>
      );
    case "Sealed":
      return (
        <Step
          name="Submit result"
          description="Get the signed result and send the qualifying order to the test fund. This can’t be undone. A zero result closes the order and returns the shares."
          kind="dispatch"
          {...props}
        />
      );
    case "Pending":
      return registrar && account ? (
        <Fund key={data.count.toString()} data={data} submit={submit} disabled={disabled} />
      ) : (
        <Info title="Waiting for cash">
          The test fund may buy the remaining {compact(data.pending)} shares in parts. The registrar
          sets the quantity and price each time. Holders can collect any available payments while
          unsold shares stay in this order.
        </Info>
      );
    case "Funded":
      return (
        <Step
          name="Allocate shares"
          description="The fund has paid. Calculate how many shares each holder sold using the fixed holder order. Unsold shares stay in this order."
          kind="allocateShares"
          {...props}
        />
      );
    case "SharesAllocated":
      return (
        <Step
          name="Allocate cash"
          description="Split the payment among holders based on how many shares each sold. They can then collect their share. Earlier payments stay available."
          kind="allocateCash"
          {...props}
        />
      );
    case "Settled":
      return (
        <Info title="Order complete">
          All shares in this order have sold. Each holder can still collect any unclaimed payments.
        </Info>
      );
    case "Voided":
      return (
        <Info title="Reservations returned">
          The order never reached the fund. Reserved shares have returned to the holders’ free
          balances.
        </Info>
      );
  }
}
function Info({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="panel column">
      <h3>{title}</h3>
      <p className="subtle">{children}</p>
    </section>
  );
}
function Step({
  name,
  description,
  kind,
  submit,
  disabled,
}: Control & {
  name: string;
  description: string;
  kind: "seal" | "dispatch" | "expire" | "allocateShares" | "allocateCash";
}) {
  const { account } = useDesk();
  return (
    <section className="panel column">
      <div className="label">Next step · Any wallet</div>
      <h2>{name}</h2>
      <p className="subtle">{description}</p>
      {account && (
        <button className="button" disabled={disabled} onClick={() => void submit({ kind })}>
          {name}
        </button>
      )}
    </section>
  );
}
function Reserve({ submit, disabled }: Control) {
  const [amount, setAmount] = useState("");
  const [error, setError] = useState("");
  const [review, setReview] = useState<bigint>();
  return (
    <form
      className="panel column"
      autoComplete="off"
      onSubmit={(e) => {
        e.preventDefault();
        setError("");
        try {
          const value = parseUnits6(amount.trim());
          if (value > INVENTORY) throw Error("Maximum 800,000 shares per instruction.");
          if (review !== value) {
            setReview(value);
            return;
          }
          void submit({ kind: "reserve", amount: value });
        } catch (e) {
          setError(message(e));
        }
      }}
    >
      <div className="label">Private instruction</div>
      <h2>Reserve shares</h2>
      {review === undefined ? (
        <label className="field">
          Shares to sell
          <input
            className="input"
            maxLength={16}
            inputMode="decimal"
            placeholder="0.000000"
            disabled={disabled}
            value={amount}
            required
            onChange={(e) => {
              setAmount(e.target.value);
              setError("");
            }}
          />
          <small>Up to 800,000 test shares. Enter zero if you want to sit out this order.</small>
        </label>
      ) : (
        <div>
          <strong className={styles.value}>{formatUnits6(review)}</strong>
          <p>shares to reserve · {compact(INVENTORY - review)} free</p>
        </div>
      )}
      <p className="small subtle">
        Reserving shares sends a sell request. The fund hasn’t paid yet. You can submit only once.
        The registrar can see this amount. Other holders can’t open your statement.
      </p>
      {review !== undefined && (
        <p className="small subtle">
          Once submitted, you can’t cancel your request individually. Once the order reaches the
          fund, it can’t be reversed. The registrar sets each sale’s price and timing. There’s no
          deadline for the fund to pay.
        </p>
      )}
      <Notice error={error} />
      <div className="actions">
        <button className="button" type="submit" disabled={disabled}>
          {review === undefined ? (
            "Review instruction"
          ) : (
            <>
              <LockKeyhole size={17} />
              Encrypt & reserve
            </>
          )}
        </button>
        {review !== undefined && (
          <button
            className="button secondary"
            type="button"
            disabled={disabled}
            onClick={() => setReview(undefined)}
          >
            Edit
          </button>
        )}
      </div>
    </form>
  );
}

function Fund({ data, submit, disabled }: Control) {
  const { client } = useDesk();
  const [funds, setFunds] = useState<Awaited<ReturnType<typeof funding>>>();
  const [error, setError] = useState("");
  const [cash, setCash] = useState("");
  const [shares, setShares] = useState("");
  const [review, setReview] = useState<{ sold: bigint; cash: bigint }>();
  useEffect(() => {
    let ignore = false;
    setFunds(undefined);
    setError("");
    funding(client, data.order.registrar, data.order.controller).then(
      (v) => {
        if (!ignore) setFunds(v);
      },
      () => {
        if (!ignore) setError("Could not read your cash and allowance. Refresh this order.");
      },
    );
    return () => {
      ignore = true;
    };
  }, [client, data]);
  const kind =
    review && funds && funds.cash < review.cash
      ? "mint"
      : review && funds && funds.allowance !== review.cash
        ? "approve"
        : "fund";
  return (
    <form
      className="panel column"
      onSubmit={(e) => {
        e.preventDefault();
        try {
          setError("");
          if (!review) {
            const inputs = { sold: parseUnits6(shares.trim()), cash: parseUnits6(cash.trim()) };
            validateFunding(data, inputs.sold, inputs.cash);
            setReview(inputs);
            return;
          }
          void submit({ ...review, kind });
        } catch (e) {
          setError(message(e));
        }
      }}
    >
      <div className="label">Registrar · Installment {(data.count + 1n).toString()}</div>
      <h2>Fund a payment</h2>
      {!review ? (
        <div className={styles.grid}>
          <label className="field">
            Shares sold
            <input
              className="input"
              maxLength={16}
              required
              inputMode="decimal"
              placeholder="0.000000"
              value={shares}
              disabled={disabled}
              onChange={(e) => setShares(e.target.value)}
            />
            <small>{compact(data.pending)} still in order</small>
          </label>
          <label className="field">
            Cash · USDCMock
            <input
              className="input"
              maxLength={16}
              required
              inputMode="decimal"
              placeholder="0.000000"
              value={cash}
              disabled={disabled}
              onChange={(e) => setCash(e.target.value)}
            />
            <small>
              Enter the total for this sale. Order limit left: {compact(MAX_CASH - data.cash)}
            </small>
          </label>
        </div>
      ) : (
        <dl className="details">
          <div>
            <dt>Shares to sell</dt>
            <dd>{formatUnits6(review.sold)}</dd>
          </div>
          <div>
            <dt>Shares remaining</dt>
            <dd>{formatUnits6(data.pending - review.sold)}</dd>
          </div>
          <div>
            <dt>New cash</dt>
            <dd>{formatUnits6(review.cash)} USDCMock</dd>
          </div>
        </dl>
      )}
      {funds && (
        <p className="small subtle">
          Wallet: {formatUnits6(funds.cash)} USDCMock · Approved to this order:{" "}
          {formatUnits6(funds.allowance)}
        </p>
      )}
      {review && funds && (
        <p className="small">
          {kind === "mint"
            ? `Request the missing ${formatUnits6(review.cash - funds.cash)} USDCMock from the test token. Mint limits apply.`
            : kind === "approve"
              ? "Approve just this amount to the verified controller. Funding is a separate step."
              : "This transfers cash into the test fund, sells the shares and wraps the proceeds. It cannot be reversed."}
        </p>
      )}
      <Notice error={error} busy={!funds ? "Checking test cash and allowance…" : ""} />
      <div className="actions">
        <button className="button" disabled={disabled || !funds} type="submit">
          {!review
            ? "Review payment"
            : kind === "mint"
              ? "Mint test cash"
              : kind === "approve"
                ? "Approve exact amount"
                : "Fund installment"}
        </button>
        {review && (
          <button
            type="button"
            className="button secondary"
            disabled={disabled}
            onClick={() => {
              setReview(undefined);
              setError("");
            }}
          >
            Edit
          </button>
        )}
      </div>
    </form>
  );
}
