import defaults from '@/data/cardServicing.json';
import { demoEmployee } from '@/config/employee-session';
import { getCardsByClientId, setCardStatus, setCreditLimit } from './cardService';
import type { ResolvedCard } from '@/lib/banking-types';

export type DebitLimits = {
  atm: number;
  inStore: number;
  online: number;
};

export type ServicingRecord = {
  id: string;
  date: string;
  employee: string;
  action: string;
  details: string;
};

type CardProfile = {
  permanent: DebitLimits;
  temporary: DebitLimits | null;
  expiresAt: string | null;
  history: ServicingRecord[];
};

function storageKey(card: ResolvedCard): string {
  return `northshield-card-servicing-${card.clientId}-${card.cardType}-${card.id}`;
}

export function readCardProfile(card: ResolvedCard): CardProfile {
  const initial: CardProfile = {
    permanent: { ...defaults.debitLimits },
    temporary: null,
    expiresAt: null,
    history: [],
  };

  if (typeof window === 'undefined') {
    return initial;
  }

  const saved = window.localStorage.getItem(storageKey(card));
  const profile: CardProfile = saved ? JSON.parse(saved) : initial;

  // Temporary limits automatically expire when the profile is read.
  if (profile.expiresAt && Date.parse(profile.expiresAt) <= Date.now()) {
    profile.temporary = null;
    profile.expiresAt = null;
  }

  return profile;
}

function saveRecord(
  card: ResolvedCard,
  profile: CardProfile,
  action: string,
  details: string
): void {
  profile.history.unshift({
    id: crypto.randomUUID(),
    date: new Date().toISOString(),
    employee: demoEmployee.id,
    action,
    details,
  });

  window.localStorage.setItem(storageKey(card), JSON.stringify(profile));
}

// Re-read the card before changing it, rather than trusting stale UI state.
async function currentCard(card: ResolvedCard): Promise<ResolvedCard> {
  const cards = await getCardsByClientId(card.clientId);
  const current = cards.find(item => item.id === card.id && item.cardType === card.cardType);
  if (!current) {
    throw new Error('Card not found.');
  }
  return current;
}

export async function activateCard(card: ResolvedCard): Promise<void> {
  const current = await currentCard(card);
  if (current.status !== 'PENDING_ACTIVATION') {
    throw new Error('Only cards pending activation can be activated.');
  }
  await setCardStatus(current.clientId, current.id, current.cardType, 'ACTIVE');
  saveRecord(current, readCardProfile(current), 'Activation', 'Pending activation → Active');
}

export async function requestCreditIncrease(
  card: ResolvedCard,
  limit: number,
  income: number,
  employment: string
): Promise<string> {
  const current = await currentCard(card);
  if (current.cardType !== 'CREDIT' || current.status !== 'ACTIVE') {
    throw new Error('Select an active credit card.');
  }
  if (!Number.isFinite(limit) || limit <= current.creditLimit || limit > 50000) {
    throw new Error('Enter a higher limit, up to 50,000 in this demo.');
  }
  if (!Number.isFinite(income) || income <= 0 || !employment) {
    throw new Error('Enter annual income and employment status.');
  }

  // Fictional decision rules for demonstration only.
  let decision = 'Pending review';
  if (limit <= income * 0.2 && limit <= current.creditLimit * 2) {
    decision = 'Approved';
    await setCreditLimit(current.clientId, current.id, limit);
  } else if (limit > income * 0.5) {
    decision = 'Declined';
  }

  saveRecord(current, readCardProfile(current), 'Credit limit application',
    `${current.creditLimit} → ${limit} ${current.currency}; ${decision}`);
  return decision;
}

export async function updateDebitLimits(
  card: ResolvedCard,
  limits: DebitLimits,
  hours: number
): Promise<void> {
  const current = await currentCard(card);
  if (current.cardType !== 'DEBIT' || current.status !== 'ACTIVE') {
    throw new Error('Select an active debit card.');
  }
  if (![0, 24, 48, 168].includes(hours)) {
    throw new Error('Invalid duration.');
  }
  if (
    !Number.isInteger(limits.atm) || limits.atm < 0 || limits.atm > defaults.maximumLimits.atm ||
    !Number.isInteger(limits.inStore) || limits.inStore < 0 || limits.inStore > defaults.maximumLimits.inStore ||
    !Number.isInteger(limits.online) || limits.online < 0 || limits.online > defaults.maximumLimits.online
  ) {
    throw new Error('Enter whole-number limits within the displayed maximums.');
  }
  const profile = readCardProfile(current);
  const previous = profile.temporary ?? profile.permanent;
  if (hours === 0) {
    profile.permanent = limits;
    profile.temporary = null;
    profile.expiresAt = null;
  } else {
    profile.temporary = limits;
    profile.expiresAt = new Date(Date.now() + hours * 3600000).toISOString();
  }
  saveRecord(current, profile, 'Debit limits',
    `ATM ${previous.atm} → ${limits.atm}; Store ${previous.inStore} → ${limits.inStore}; Online ${previous.online} → ${limits.online}; ${hours ? hours + ' hours' : 'Permanent'}`);
}
