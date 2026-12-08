# 0021 — "Comprato" da chi scrive la lista

Chi scrive una lista (proprietario o membro, ADR 0007) può segnare un suo
regalo come **comprato**: se l'è preso da sé, e nessuno deve più regalarlo.
Sulla card c'è "L'ho comprato io" (e "Non l'ho comprato" per tornare
indietro); il regalo prende il badge "Comprato" e si vede come preso.

Sul server sono due campi a parte, `Wish.bought_at` e `Wish.bought_by`, con
`POST`/`DELETE /api/lists/<id>/items/<id>/bought`. Sul link condiviso il
regalo ha `bought: true`, compare come preso ("Ce l'ha già"), esce dai "Da
prendere" e dal conteggio delle liste salvate, non si spunta (409) e sblocca
i regali che "vanno con" lui (ADR 0009). Il controllo notturno dei prezzi non
lo rilegge più.

**Perché non la spunta di chi regala.** Riusare `gifted_at` avrebbe due
problemi. Con la sorpresa accesa (ADR 0002) chi scrive la lista non vede le
spunte: se qualcuno l'ha già spuntato, il proprietario o non potrebbe
segnarlo (e capirebbe che è stato preso) o la sovrascriverebbe cancellando la
chiave di chi l'aveva spuntato. Un campo a parte non guarda le spunte, non le
tocca e non le rivela; è suo, quindi lo vede sempre, sorpresa o no.

**Chi l'aveva spuntato.** Se qualcuno l'aveva già spuntato e poi il
proprietario lo segna comprato, sul link vede "Ce l'ha già" sopra la sua
spunta e può annullarla (e cercare un'alternativa). Nessuna notifica: il
proprietario non sa che c'era una spunta.

**Costo accettato:** "comprato" non dice da chi (anche se `bought_by` lo
ricorda); il conteggio "presi" della lista (`gifted_count`) resta quello delle
spunte e non conta i comprati.

**Quando rivederla:** se serve avvisare chi aveva spuntato, o contare i
comprati nei totali della lista.
