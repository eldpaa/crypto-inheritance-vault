import { bscScanAddressUrl, shortenAddress } from "./utils";

interface VaultCalendarParams {
  vaultAddress: string;
  lastActiveTimestamp: number;
  heartbeatInterval: number;
  gracePeriodDuration: number;
}

function toICSDateUTC(unixSeconds: number): string {
  const date = new Date(unixSeconds * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    date.getUTCFullYear() +
    pad(date.getUTCMonth() + 1) +
    pad(date.getUTCDate()) +
    "T" +
    pad(date.getUTCHours()) +
    pad(date.getUTCMinutes()) +
    pad(date.getUTCSeconds()) +
    "Z"
  );
}

function escapeICS(text: string): string {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/\n/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;");
}

/**
 * Generates an RFC 5545 .ics calendar file purely client-side (zero server storage)
 * with two reminders: an early check-in before heartbeat expiry and a critical
 * Grace Period alert before the vault becomes claimable.
 */
export function downloadVaultCalendarICS({
  vaultAddress,
  lastActiveTimestamp,
  heartbeatInterval,
  gracePeriodDuration,
}: VaultCalendarParams): void {
  const nowSec = Math.floor(Date.now() / 1000);
  const heartbeatDeadline = lastActiveTimestamp + heartbeatInterval;
  const unlockDeadline = heartbeatDeadline + gracePeriodDuration;

  // Remind at 80% of heartbeat interval (or 5 seconds before if ultra-short testnet timer)
  const leadOffset =
    heartbeatInterval >= 86400
      ? Math.min(7 * 86400, Math.floor(heartbeatInterval * 0.2))
      : Math.max(10, Math.floor(heartbeatInterval * 0.2));

  const earlyReminderTs = Math.max(nowSec + 60, heartbeatDeadline - leadOffset);
  const graceAlertTs = Math.max(nowSec + 60, heartbeatDeadline);

  const explorerUrl = bscScanAddressUrl(vaultAddress);
  const shortAddr = shortenAddress(vaultAddress);
  const dtStamp = toICSDateUTC(nowSec);

  const buildEvent = (
    uidSuffix: string,
    startSec: number,
    summary: string,
    description: string
  ) => [
    "BEGIN:VEVENT",
    `UID:inheritance-vault-${vaultAddress}-${uidSuffix}@local`,
    `DTSTAMP:${dtStamp}`,
    `DTSTART:${toICSDateUTC(startSec)}`,
    `DTEND:${toICSDateUTC(startSec + 1800)}`,
    `SUMMARY:${escapeICS(summary)}`,
    `DESCRIPTION:${escapeICS(description)}`,
    `URL:${explorerUrl}`,
    "BEGIN:VALARM",
    "TRIGGER:-PT30M",
    "ACTION:DISPLAY",
    `DESCRIPTION:${escapeICS(summary)}`,
    "END:VALARM",
    "END:VEVENT",
  ];

  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Inheritance Vault//On-Chain Legacy Protocol//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    ...buildEvent(
      `heartbeat-${heartbeatDeadline}`,
      earlyReminderTs,
      `[Inheritance Vault] Heartbeat Ping Reminder (${shortAddr})`,
      `Your Inheritance Vault (${vaultAddress}) heartbeat timer ends soon. Open the dApp and click Ping ("I'm Alive") to reset the countdown.\n\nExplorer: ${explorerUrl}`
    ),
    ...buildEvent(
      `grace-${unlockDeadline}`,
      graceAlertTs,
      `[URGENT] Grace Period Started — Vault ${shortAddr}`,
      `Your Inheritance Vault (${vaultAddress}) has entered its Grace Period. Ping before ${new Date(
        unlockDeadline * 1000
      ).toISOString()} to prevent beneficiary unlock.\n\nExplorer: ${explorerUrl}`
    ),
    "END:VCALENDAR",
  ];

  const icsContent = lines.join("\r\n");
  const blob = new Blob([icsContent], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);

  const link = document.createElement("a");
  link.href = url;
  link.download = `inheritance-vault-${shortAddr}.ics`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
