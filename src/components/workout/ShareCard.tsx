import { useState } from "react";
import { Button, Card, Spinner } from "../ui";
import { useCreateShareLink, useRevokeShareLink, useShareLink } from "../../lib/queries";
import { syncedAt } from "../../lib/format";

/** Create, copy or turn off the read-only link for a trainer. */
export function ShareCard() {
  const q = useShareLink();
  const create = useCreateShareLink();
  const revoke = useRevokeShareLink();
  const [note, setNote] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const link = q.data?.link ?? null;
  const url = link ? `${location.origin}/share/${link.token}` : "";
  const error = (q.error ?? create.error ?? revoke.error) as Error | null;

  const send = async () => {
    setNote(null);
    try {
      if (navigator.share) await navigator.share({ title: "My workouts", url });
      else {
        await navigator.clipboard.writeText(url);
        setNote("Link copied.");
      }
    } catch (e) {
      if ((e as Error).name !== "AbortError") setNote("Couldn’t share. Press and hold the link to copy it.");
    }
  };

  return (
    <Card className="space-y-3">
      <div>
        <h2 className="text-sm font-semibold">Share with your trainer</h2>
        <p className="text-xs text-[var(--text-dim)]">
          A read-only page with your workouts, gym progress and Whoop cardio. Anyone who has the
          link can open it, without logging in. Food isn’t included, and body weight only shows as % change.
        </p>
      </div>
      {q.isLoading ? (
        <Spinner />
      ) : link ? (
        <>
          <a
            href={url}
            target="_blank"
            rel="noreferrer"
            className="block break-all rounded-lg bg-[var(--surface-2)] px-3 py-2 text-xs underline"
          >
            {url}
          </a>
          <p className="text-[11px] text-[var(--text-dim)]">
            {link.last_viewed_at
              ? `Last opened ${syncedAt(link.last_viewed_at)} · ${link.view_count} time${link.view_count === 1 ? "" : "s"} in total`
              : "Not opened yet"}
          </p>
          <div className="flex gap-2">
            <Button className="flex-1" onClick={send}>
              Send link
            </Button>
            <Button
              variant={confirming ? "danger" : "subtle"}
              disabled={revoke.isPending}
              onClick={() => {
                if (!confirming) return setConfirming(true);
                setConfirming(false);
                setNote(null);
                revoke.mutate();
              }}
            >
              {confirming ? "Yes, turn it off" : "Turn off"}
            </Button>
          </div>
        </>
      ) : !q.data ? (
        // Couldn't check: "Create link" here would silently turn off a link that exists.
        <Button variant="subtle" className="w-full" disabled={q.isFetching} onClick={() => q.refetch()}>
          {q.isFetching ? <Spinner /> : "Try again"}
        </Button>
      ) : (
        <Button className="w-full" disabled={create.isPending} onClick={() => create.mutate()}>
          {create.isPending ? <Spinner /> : "Create link"}
        </Button>
      )}
      {note && <p className="text-xs">{note}</p>}
      {error && <p className="text-xs text-[var(--warn)]">{error.message}</p>}
    </Card>
  );
}
