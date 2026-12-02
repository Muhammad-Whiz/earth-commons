'use client';

// Watch digest bell: GDACS Red/Orange + USGS M5+ in the last 24h, from /api/alerts/digest.
// Also hosts the web push toggle (Phase 5): subscribe this device to VAPID push
// so the hourly loop can deliver real alert digests to the operating system.
import { useEffect, useState } from 'react';
import { useSession } from 'next-auth/react';
import { Bell, BellRing, BellOff, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import {
  currentPushState,
  pushSupported,
  subscribeToPush,
  unsubscribeFromPush,
  type PushState,
} from '@/lib/push-client';

interface AlertItem {
  id: string; kind: string; title: string; country?: string | null;
  lat: number; lon: number; magnitude?: number | null; alertLevel?: string | null;
  time?: string | null; url?: string | null;
}
interface Digest {
  items: AlertItem[];
  counts: { gdacsRedOrange: number; usgsM5plus: number; total: number };
  sourceErrors: string[];
  note: string;
  attribution: Record<string, string>;
  fetchedAt: number;
}

export function AlertsBell() {
  const { data: session } = useSession();
  const signedIn = Boolean(session?.user);
  const [digest, setDigest] = useState<Digest | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [pushState, setPushState] = useState<PushState>('default');
  const [pushBusy, setPushBusy] = useState(false);
  const [pushMsg, setPushMsg] = useState<string | null>(null);

  useEffect(() => {
    currentPushState().then(setPushState);
  }, []);

  const enablePush = async () => {
    setPushBusy(true);
    setPushMsg(null);
    const r = await subscribeToPush();
    setPushBusy(false);
    if (r.ok) {
      setPushState('subscribed');
      setPushMsg('This device will now receive hazard alert pushes.');
    } else {
      setPushMsg(r.error ?? 'Could not subscribe');
    }
  };

  const disablePush = async () => {
    setPushBusy(true);
    setPushMsg(null);
    const r = await unsubscribeFromPush();
    setPushBusy(false);
    if (r.ok) {
      setPushState('default');
      setPushMsg('Push disabled for this device.');
    } else {
      setPushMsg(r.error ?? 'Could not unsubscribe');
    }
  };

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const r = await fetch('/api/alerts/digest');
      if (!r.ok) throw new Error(`digest HTTP ${r.status}`);
      setDigest(await r.json());
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const count = digest?.counts.total ?? 0;

  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o && !digest) load();
      }}
    >
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="Open the hazard alert digest">
          <Bell className="h-4 w-4" />
          {count > 0 && (
            <span className="absolute -top-0.5 -right-0.5 rounded-full bg-destructive text-destructive-foreground text-[9px] leading-none px-1 py-0.5">
              {count}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0">
        <div className="border-b px-3 py-2 flex items-center justify-between">
          <p className="text-sm font-semibold font-display">Alert digest</p>
          {loading && <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />}
        </div>
        <div className="max-h-72 overflow-y-auto scroll-slim px-3 py-2 space-y-2">
          {error && <p className="text-xs text-destructive">{error}</p>}
          {!digest && !loading && !error && <p className="text-xs text-muted-foreground">Open to fetch the current digest.</p>}
          {digest && (
            <>
              <div className="flex gap-1.5 flex-wrap">
                <Badge variant={digest.counts.gdacsRedOrange > 0 ? 'destructive' : 'outline'} className="text-[10px]">
                  GDACS Red/Orange: {digest.counts.gdacsRedOrange}
                </Badge>
                <Badge variant={digest.counts.usgsM5plus > 0 ? 'default' : 'outline'} className="text-[10px]">
                  USGS M5+: {digest.counts.usgsM5plus}
                </Badge>
              </div>
              {digest.items.length === 0 && (
                <p className="text-xs text-muted-foreground">No Red/Orange GDACS alerts and no M5+ earthquakes in the last 24 h. A quiet day, honestly reported.</p>
              )}
              {digest.items.slice(0, 10).map((a) => (
                <div key={a.kind + a.id} className="text-xs">
                  {a.alertLevel ? (
                    <Badge variant="destructive" className="h-4 px-1 text-[9px] mr-1">{a.kind} {a.alertLevel}</Badge>
                  ) : (
                    <Badge variant="default" className="h-4 px-1 text-[9px] mr-1">M{a.magnitude ?? '?'} quake</Badge>
                  )}
                  {a.url ? (
                    <a href={a.url} target="_blank" rel="noreferrer" className="hover:underline">{a.title}</a>
                  ) : (
                    a.title
                  )}
                  <span className="text-[10px] text-muted-foreground"> {a.country ?? ''}{a.time ? `, ${new Date(a.time).toLocaleString()}` : ''}</span>
                </div>
              ))}
              {digest.sourceErrors.length > 0 && (
                <p className="text-[10px] text-amber-600">{digest.sourceErrors.join(' | ')}</p>
              )}
              <p className="text-[10px] text-muted-foreground">{digest.note}</p>
              <p className="text-[10px] text-muted-foreground">
                {digest.attribution.gdacs} | {digest.attribution.usgs} | fetched {new Date(digest.fetchedAt).toLocaleString()}
              </p>
            </>
          )}

          <div className="border-t pt-2 space-y-1.5">
            <p className="text-[11px] font-medium flex items-center gap-1.5">
              {pushState === 'subscribed' ? (
                <BellRing className="h-3.5 w-3.5 text-primary" />
              ) : (
                <BellOff className="h-3.5 w-3.5 text-muted-foreground" />
              )}
              Hazard push alerts
              <Badge variant={pushState === 'subscribed' ? 'default' : 'outline'} className="text-[9px] h-4 px-1">
                {pushState === 'subscribed' ? 'on' : pushState === 'unsupported' ? 'unsupported' : pushState === 'denied' ? 'blocked' : 'off'}
              </Badge>
            </p>
            {!signedIn && pushState !== 'subscribed' && (
              <p className="text-[10px] text-muted-foreground">Sign in to subscribe this device: pushes belong to an account.</p>
            )}
            {signedIn && pushState === 'subscribed' && (
              <Button size="sm" variant="outline" className="h-6 text-[10px]" disabled={pushBusy} onClick={() => void disablePush()}>
                {pushBusy && <Loader2 className="h-3 w-3 mr-1 animate-spin" />} Disable on this device
              </Button>
            )}
            {signedIn && (pushState === 'default' || pushState === 'granted') && (
              <Button size="sm" variant="outline" className="h-6 text-[10px]" disabled={pushBusy || !pushSupported()} onClick={() => void enablePush()}>
                {pushBusy && <Loader2 className="h-3 w-3 mr-1 animate-spin" />} Enable on this device
              </Button>
            )}
            {pushState === 'denied' && (
              <p className="text-[10px] text-muted-foreground">Notifications are blocked in the browser settings; enable them there, then retry.</p>
            )}
            {pushState === 'unsupported' && (
              <p className="text-[10px] text-muted-foreground">This browser cannot do web push (or the page is not served over HTTPS). The digest above always stays available in-app.</p>
            )}
            {pushMsg && <p className={`text-[10px] ${pushMsg.startsWith('This device') || pushMsg.startsWith('Push disabled') ? 'text-primary' : 'text-destructive'}`}>{pushMsg}</p>}
            {signedIn && pushState !== 'unsupported' && (
              <p className="text-[10px] text-muted-foreground">iOS Safari only delivers push to sites installed via Add to Home Screen; that is an Apple rule, stated plainly.</p>
            )}
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
