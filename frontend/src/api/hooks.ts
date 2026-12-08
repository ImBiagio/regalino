import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { ApiError, api } from '../lib/api'
import { gettext } from '../lib/i18n'
import type {
  AiQuote,
  AiWallet,
  AuthConfig,
  GiftIdea,
  GiftIdeaPayload,
  GiftImage,
  ExtensionToken,
  GiftSuggestion,
  ImportList,
  ImportRead,
  Invite,
  LinkDescription,
  NotificationList,
  LinkDetails,
  SavedList,
  WatchedItem,
  SharedWish,
  SharedWishList,
  SuggestPayload,
  UUID,
  Wish,
  WishList,
  WishPayload,
} from '../lib/types'

export const keys = {
  lists: ['lists'] as const,
  list: (id: UUID) => ['lists', id] as const,
  items: (id: UUID) => ['lists', id, 'items'] as const,
  ideas: ['ideas'] as const,
  shared: (token: string) => ['shared', token] as const,
  invite: (token: string) => ['invites', token] as const,
  notifications: ['notifications'] as const,
  savedLists: ['saved-lists'] as const,
  watches: ['watches'] as const,
  extensionTokens: ['extension-tokens'] as const,
  authConfig: ['auth-config'] as const,
  aiQuote: (features: string[], fast: boolean) => ['ai-quote', fast, ...features] as const,
  aiWallet: ['ai-wallet'] as const,
}

/* ------------------------------------------------- account della suite -- */

/** Dove sono account, chiavi AI e login su cornhub (ADR 0020). */
export function useAuthConfig() {
  return useQuery({
    queryKey: keys.authConfig,
    queryFn: () => api.get<AuthConfig>('/api/auth/config'),
    staleTime: Infinity,
  })
}

/** Chi paga e quanto costa una funzione AI, prima di premere il bottone. */
export function useAiQuote(features: string[], fast = false, enabled = true) {
  return useQuery({
    queryKey: keys.aiQuote(features, fast),
    queryFn: () => api.get<AiQuote>('/api/ai/quote', { features: features.join(','), fast: fast ? 1 : 0 }),
    enabled: enabled && features.length > 0,
    staleTime: 60_000,
  })
}

/** Pannocchie rimaste oggi e chiavi dell'utente (contatore nella barra dell'app). */
export function useAiWallet() {
  return useQuery({
    queryKey: keys.aiWallet,
    queryFn: () => api.get<AiWallet>('/api/ai/wallet'),
    staleTime: 30_000,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  })
}

/** Dopo una chiamata AI: contatore e stime si aggiornano subito. */
export function useRefreshAi() {
  const client = useQueryClient()
  return () => {
    void client.invalidateQueries({ queryKey: keys.aiWallet })
    void client.invalidateQueries({ queryKey: ['ai-quote'] })
  }
}

/* ------------------------------------------------------------ le mie liste -- */

export function useLists() {
  return useQuery({
    queryKey: keys.lists,
    queryFn: () => api.get<WishList[]>('/api/lists'),
  })
}

export function useList(listId: UUID | undefined) {
  return useQuery({
    queryKey: keys.list(listId!),
    queryFn: () => api.get<WishList>(`/api/lists/${listId}`),
    enabled: Boolean(listId),
  })
}

type ListPayload = Partial<
  Pick<WishList, 'title' | 'description' | 'event_date' | 'show_gifted'> & {
    /** Tutte le liste da includere, non la differenza. */
    included_list_ids: UUID[]
  }
>

/** PATCH se c'e' l'id, altrimenti POST: la stessa mutation crea e modifica. */
export function useSaveList() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ id, ...body }: ListPayload & { id?: UUID }) =>
      id ? api.patch<WishList>(`/api/lists/${id}`, body) : api.post<WishList>('/api/lists', body),
    // Anche i regali: cambiare "mostrami cosa e' stato regalato" cambia cosa arriva.
    onSuccess: () => client.invalidateQueries({ queryKey: keys.lists }),
  })
}

export function useDeleteList() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (id: UUID) => api.delete<void>(`/api/lists/${id}`),
    onSuccess: (_data, id) => {
      client.removeQueries({ queryKey: keys.list(id) })
      return client.invalidateQueries({ queryKey: keys.lists, exact: true })
    },
  })
}

export function useRegenerateLink(listId: UUID) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: () => api.post<WishList>(`/api/lists/${listId}/regenerate-link`),
    onSuccess: () => client.invalidateQueries({ queryKey: keys.lists }),
  })
}

/* ------------------------------------------------- scrivere la lista insieme -- */

/** `true` crea (o rinnova) il link d'invito, `false` lo spegne. */
export function useInviteLink(listId: UUID) {
  const client = useQueryClient()
  const url = `/api/lists/${listId}/invite-link`
  return useMutation({
    mutationFn: (enable: boolean) => (enable ? api.post<WishList>(url) : api.delete<WishList>(url)),
    onSuccess: () => client.invalidateQueries({ queryKey: keys.lists }),
  })
}

/** Toglie un membro (il proprietario) o se stesso (un membro che esce). */
export function useRemoveMember(listId: UUID) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (userId: UUID) =>
      api.delete<WishList | void>(`/api/lists/${listId}/members/${userId}`),
    onSuccess: () => client.invalidateQueries({ queryKey: keys.lists }),
  })
}

export function useInvite(token: string) {
  return useQuery({
    queryKey: keys.invite(token),
    queryFn: () => api.get<Invite>(`/api/invites/${token}`),
    retry: false,
  })
}

export function useAcceptInvite(token: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: () => api.post<WishList>(`/api/invites/${token}`),
    onSuccess: () => client.invalidateQueries({ queryKey: keys.lists }),
  })
}

export function useWishes(listId: UUID) {
  return useQuery({
    queryKey: keys.items(listId),
    queryFn: () => api.get<Wish[]>(`/api/lists/${listId}/items`),
  })
}

/** Ogni scrittura su un regalo cambia anche i contatori della lista. */
function useListInvalidation() {
  const client = useQueryClient()
  return () => client.invalidateQueries({ queryKey: keys.lists })
}

export function useSaveWish(listId: UUID) {
  const invalidate = useListInvalidation()
  const base = `/api/lists/${listId}/items`
  return useMutation({
    mutationFn: ({ id, ...body }: Partial<WishPayload> & { id?: UUID }) =>
      id ? api.patch<Wish>(`${base}/${id}`, body) : api.post<Wish>(base, body),
    onSuccess: invalidate,
  })
}

export function useDeleteWish(listId: UUID) {
  const invalidate = useListInvalidation()
  return useMutation({
    mutationFn: (id: UUID) => api.delete<void>(`/api/lists/${listId}/items/${id}`),
    onSuccess: invalidate,
  })
}

/** Toglie una spunta sbagliata (solo con "mostrami cosa e' stato regalato"). */
export function useClearGift(listId: UUID) {
  const invalidate = useListInvalidation()
  return useMutation({
    mutationFn: (id: UUID) => api.delete<Wish>(`/api/lists/${listId}/items/${id}/gift`),
    onSuccess: invalidate,
  })
}

/** "Comprato" da chi scrive la lista (ADR 0021): `bought` vero lo segna. */
export function useMarkBought(listId: UUID) {
  const invalidate = useListInvalidation()
  return useMutation({
    mutationFn: ({ id, bought }: { id: UUID; bought: boolean }) => {
      const url = `/api/lists/${listId}/items/${id}/bought`
      return bought ? api.post<Wish>(url) : api.delete<Wish>(url)
    },
    onSuccess: invalidate,
  })
}

/* --------------------------------------------------------- prezzi e avvisi -- */

/** La campanella su un regalo della propria lista: `watch` vero la mette. */
export function useWatchWish(listId: UUID) {
  const invalidate = useListInvalidation()
  return useMutation({
    mutationFn: ({ id, watch }: { id: UUID; watch: boolean }) => {
      const url = `/api/lists/${listId}/items/${id}/watch`
      return watch ? api.post<Wish>(url) : api.delete<Wish>(url)
    },
    onSuccess: invalidate,
  })
}

export function useWatchIdea() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ id, watch }: { id: UUID; watch: boolean }) => {
      const url = `/api/ideas/${id}/watch`
      return watch ? api.post<GiftIdea>(url) : api.delete<GiftIdea>(url)
    },
    onSuccess: () => client.invalidateQueries({ queryKey: keys.ideas }),
  })
}

/** La campanella di chi ha il link (serve un account). */
export function useWatchSharedWish(token: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ id, watch }: { id: UUID; watch: boolean }) => {
      const url = `/api/shared/${token}/items/${id}/watch`
      return watch ? api.post<SharedWish>(url) : api.delete<SharedWish>(url)
    },
    onSuccess: () => client.invalidateQueries({ queryKey: keys.shared(token) }),
  })
}

/* --------------------------------------------------------- liste salvate -- */

/** Le liste degli altri salvate dal loro link (ADR 0014). */
export function useSavedLists() {
  return useQuery({
    queryKey: keys.savedLists,
    queryFn: () => api.get<SavedList[]>('/api/saved-lists'),
  })
}

/** "Salva lista" sul link condiviso: aggiorna sia la pagina sia l'elenco. */
export function useSaveSharedList(token: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (save: boolean) => {
      const url = `/api/shared/${token}/save`
      return save ? api.post<{ saved: boolean }>(url) : api.delete<{ saved: boolean }>(url)
    },
    onSuccess: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: keys.shared(token) }),
        client.invalidateQueries({ queryKey: keys.savedLists }),
      ]),
  })
}

/** Togliere una lista salvata dall'elenco, anche se il link non vale piu'. */
export function useRemoveSavedList() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (id: UUID) => api.delete<void>(`/api/saved-lists/${id}`),
    onSuccess: () => client.invalidateQueries({ queryKey: keys.savedLists }),
  })
}

/** I regali e le idee con la campanella dell'utente, l'ultima messa in cima. */
export function useWatches() {
  return useQuery({
    queryKey: keys.watches,
    queryFn: () => api.get<WatchedItem[]>('/api/watches'),
  })
}

/** Togliere la campanella dalla schermata "Campanelle": anche liste e idee la perdono. */
export function useRemoveWatch() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (id: UUID) => api.delete<void>(`/api/watches/${id}`),
    onSuccess: () =>
      Promise.all(
        [keys.watches, keys.lists, keys.ideas, ['shared']].map((queryKey) =>
          client.invalidateQueries({ queryKey }),
        ),
      ),
  })
}

/** Gli avvisi dell'utente; si rileggono da soli ogni minuto per il contatore. */
export function useNotifications(enabled: boolean) {
  return useQuery({
    queryKey: keys.notifications,
    queryFn: () => api.get<NotificationList>('/api/notifications'),
    enabled,
    refetchInterval: 60_000,
  })
}

export function useMarkNotificationsRead() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: () => api.post<void>('/api/notifications'),
    onSuccess: () => client.invalidateQueries({ queryKey: keys.notifications }),
  })
}

/* ------------------------------------------------------------------- foto -- */

/** Foto dal dispositivo: torna l'id da mettere in `image_id` al salvataggio. */
export function useUploadImage() {
  return useMutation({
    mutationFn: (file: File) => {
      const form = new FormData()
      form.append('file', file)
      return api.post<GiftImage>('/api/images', form)
    },
  })
}

/** Foto da un link: un'immagine diretta o la pagina del negozio (og:image). */
export function useImageFromUrl() {
  return useMutation({
    mutationFn: (url: string) => api.post<GiftImage>('/api/images/from-url', { url }),
  })
}

/** Nome, prezzo, note e foto dal link del negozio, per compilare il form. */
export function useReadLink() {
  return useMutation({
    mutationFn: (body: { url: string; image: boolean }) =>
      api.post<LinkDetails>('/api/links/read', body),
  })
}

/** Nome, prezzo e note scritti dall'AI: arrivano dopo, anche decine di secondi. */
export function useDescribeLink() {
  const refreshAi = useRefreshAi()
  return useMutation({
    mutationFn: (describeId: string) =>
      api.post<LinkDescription>('/api/links/describe', { describe_id: describeId }),
    // Una pannocchia in meno (``describe``): il contatore si aggiorna subito.
    onSettled: refreshAi,
  })
}

/* ------------------------------------------------------------ da regalare -- */

export function useIdeas() {
  return useQuery({
    queryKey: keys.ideas,
    queryFn: () => api.get<GiftIdea[]>('/api/ideas'),
  })
}

export function useSaveIdea() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ id, ...body }: Partial<GiftIdeaPayload> & { id?: UUID }) =>
      id ? api.patch<GiftIdea>(`/api/ideas/${id}`, body) : api.post<GiftIdea>('/api/ideas', body),
    onSuccess: () => client.invalidateQueries({ queryKey: keys.ideas }),
  })
}

export function useDeleteIdea() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (id: UUID) => api.delete<void>(`/api/ideas/${id}`),
    onSuccess: () => client.invalidateQueries({ queryKey: keys.ideas }),
  })
}

/** "Ispirami": idee regalo dall'AI di cornhub per una persona. */
export function useSuggestGifts() {
  const refreshAi = useRefreshAi()
  return useMutation({
    mutationFn: (body: SuggestPayload) => api.post<GiftSuggestion[]>('/api/ideas/suggest', body),
    onSettled: refreshAi,
  })
}

/** Alternative a un regalo gia' preso, dal link condiviso. */
export function useSharedSuggest(token: string) {
  const refreshAi = useRefreshAi()
  return useMutation({
    mutationFn: (body: { item_id: UUID; exclude?: string[] }) =>
      api.post<GiftSuggestion[]>(`/api/shared/${token}/suggest`, body),
    onSettled: refreshAi,
  })
}

/* ------------------------------------------------------- lista condivisa -- */

/**
 * `viewer` e' l'utente loggato (o `null`): la risposta cambia se chi guarda e'
 * il proprietario, quindi la query aspetta che la sessione sia ripresa.
 */
export function useSharedList(token: string, viewer: UUID | null, ready: boolean) {
  return useQuery({
    queryKey: [...keys.shared(token), viewer] as const,
    queryFn: () => api.get<SharedWishList>(`/api/shared/${token}`),
    enabled: ready,
    retry: false,
    // Chi ha il link apre la lista mentre altri spuntano: meglio dati freschi.
    refetchOnWindowFocus: true,
  })
}

const CLAIMS_KEY = 'regalino.claims'

/**
 * Le chiavi dei regali spuntati da questo browser: servono a togliere la spunta
 * senza account. Se lo storage non c'e' (navigazione privata) si spunta lo
 * stesso, solo che poi non si puo' annullare da qui.
 */
export function readClaims(): Record<UUID, string> {
  try {
    return JSON.parse(localStorage.getItem(CLAIMS_KEY) ?? '{}') as Record<UUID, string>
  } catch {
    return {}
  }
}

function writeClaims(claims: Record<UUID, string>) {
  try {
    localStorage.setItem(CLAIMS_KEY, JSON.stringify(claims))
  } catch {
    // Storage pieno o bloccato: la spunta resta valida sul server.
  }
}

export function useClaimGift(token: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ id, name }: { id: UUID; name: string }) =>
      api.post<{ claim_key: string; item: SharedWish }>(`/api/shared/${token}/items/${id}/gift`, {
        name,
      }),
    onSuccess: (data, { id }) => {
      writeClaims({ ...readClaims(), [id]: data.claim_key })
      return client.invalidateQueries({ queryKey: keys.shared(token) })
    },
    onError: () => client.invalidateQueries({ queryKey: keys.shared(token) }),
  })
}

export function useReleaseGift(token: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (id: UUID) =>
      api.delete<SharedWish>(`/api/shared/${token}/items/${id}/gift`, {
        claim_key: readClaims()[id] ?? '',
      }),
    onSuccess: (_data, id) => {
      const claims = readClaims()
      delete claims[id]
      writeClaims(claims)
      return client.invalidateQueries({ queryKey: keys.shared(token) })
    },
  })
}

/* ----------------------------------------------------------------- import -- */

/** Ogni quanto chiedere se la lettura del link e' finita, e per quanto al massimo. */
const IMPORT_POLL_MS = 2000
const IMPORT_MAX_MS = 5 * 60 * 1000

const sleep = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms))

/**
 * Legge una lista da importare (ADR 0015): un file subito, un link nel worker
 * (browser e AI, anche un minuto o due) chiedendo finche' non e' pronta.
 */
export function useReadImport() {
  const refreshAi = useRefreshAi()
  return useMutation({
    // ``import_list`` va sulla chiave dell'utente: la stima accanto al bottone cambia.
    onSettled: refreshAi,
    mutationFn: async (source: { url: string } | { file: File }): Promise<ImportList[]> => {
      let body: FormData | { url: string }
      if ('file' in source) {
        body = new FormData()
        body.append('file', source.file)
      } else {
        body = { url: source.url }
      }
      let state = await api.post<ImportRead>('/api/imports/read', body)
      const started = Date.now()
      while (state.status === 'reading' && state.job_id) {
        if (Date.now() - started > IMPORT_MAX_MS) {
          throw new Error(gettext('La lettura ci mette troppo: riprova tra poco.'))
        }
        await sleep(IMPORT_POLL_MS)
        state = await api.get<ImportRead>(`/api/imports/read/${state.job_id}`)
      }
      if (state.status === 'error') {
        // Come un errore dell'API: ErrorBanner mostra anche il link a cornhub
        // (chiave AI da aggiungere, limite raggiunto).
        throw new ApiError(503, {
          detail: state.error || gettext('Non sono riuscito a leggere la lista.'),
          account_url: state.account_url,
        })
      }
      return state.lists ?? []
    },
  })
}

/** Crea le liste scelte nell'anteprima; con `group_title` tutte dentro una lista nuova. */
export function useCreateImport() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (body: { lists: ImportList[]; group_title: string }) =>
      api.post<WishList[]>('/api/imports', body),
    onSuccess: () => client.invalidateQueries({ queryKey: keys.lists }),
  })
}

/* ------------------------------------------------------------- estensione -- */

export function useExtensionTokens() {
  return useQuery({
    queryKey: keys.extensionTokens,
    queryFn: () => api.get<ExtensionToken[]>('/api/extension/tokens'),
  })
}

/** Crea la chiave per l'estensione: torna una volta sola, intera, in `key`. */
export function useCreateExtensionToken() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (name: string) =>
      api.post<ExtensionToken & { key: string }>('/api/extension/tokens', { name }),
    onSuccess: () => client.invalidateQueries({ queryKey: keys.extensionTokens }),
  })
}

export function useDeleteExtensionToken() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (id: UUID) => api.delete<void>(`/api/extension/tokens/${id}`),
    onSuccess: () => client.invalidateQueries({ queryKey: keys.extensionTokens }),
  })
}
