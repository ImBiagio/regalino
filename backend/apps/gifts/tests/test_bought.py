"""'Comprato' (ADR 0021): chi scrive la lista segna un regalo che si e' preso da se'."""

from __future__ import annotations

import pytest
from django.utils import timezone

from apps.conftest import WishFactory
from apps.gifts.models import PriceWatch, SavedList, WishListMember
from apps.gifts.prices import targets_due

pytestmark = pytest.mark.django_db


def _bought(wish_list, wish) -> str:
    return f"/api/lists/{wish_list.id}/items/{wish.id}/bought"


def _shared(wish_list, wish=None) -> str:
    base = f"/api/shared/{wish_list.share_token}"
    return f"{base}/items/{wish.id}/gift" if wish else base


def test_il_proprietario_segna_e_toglie_comprato(wish_list, user, api):
    wish = WishFactory(wish_list=wish_list)
    client = api(user)
    assert client.get(f"/api/lists/{wish_list.id}/items").data[0]["bought"] is False

    response = client.post(_bought(wish_list, wish))
    assert response.status_code == 200
    assert response.data["bought"] is True
    wish.refresh_from_db()
    assert wish.bought_by == user
    first = wish.bought_at
    # Rifarlo non cambia la data.
    client.post(_bought(wish_list, wish))
    wish.refresh_from_db()
    assert wish.bought_at == first

    response = client.delete(_bought(wish_list, wish))
    assert response.data["bought"] is False
    wish.refresh_from_db()
    assert wish.bought_at is None and wish.bought_by is None


def test_anche_chi_scrive_la_lista_insieme_puo_segnarlo(wish_list, other_user, api):
    WishListMember.objects.create(wish_list=wish_list, user=other_user)
    wish = WishFactory(wish_list=wish_list)
    assert api(other_user).post(_bought(wish_list, wish)).status_code == 200


def test_gli_altri_non_lo_segnano(wish_list, other_user, api):
    wish = WishFactory(wish_list=wish_list)
    assert api(other_user).post(_bought(wish_list, wish)).status_code == 404
    assert api().post(_bought(wish_list, wish)).status_code in (401, 403)


def test_non_rivela_e_non_tocca_le_spunte(wish_list, user, api):
    wish = WishFactory(wish_list=wish_list, gifted_at=timezone.now(), gifted_by_name="Zia")
    data = api(user).post(_bought(wish_list, wish)).data
    assert data["bought"] is True
    assert data["gifted"] is None
    wish.refresh_from_db()
    assert wish.is_gifted and wish.gifted_by_name == "Zia"


def test_sul_link_risulta_preso_e_non_si_spunta(wish_list, user, api):
    wish = WishFactory(wish_list=wish_list)
    api(user).post(_bought(wish_list, wish))

    [item] = api().get(_shared(wish_list)).data["items"]
    assert item["bought"] is True
    assert item["gifted"] is False
    assert api().post(_shared(wish_list, wish), {}, format="json").status_code == 409
    # Lo vede anche il proprietario dal suo link, sorpresa o no.
    [own] = api(user).get(_shared(wish_list)).data["items"]
    assert own["bought"] is True and own["gifted"] is None


def test_comprato_sblocca_il_regalo_che_ci_va(wish_list, user, api):
    phones = WishFactory(wish_list=wish_list, title="Cuffie")
    case = WishFactory(wish_list=wish_list, title="Custodia", requires=phones)
    assert api().post(_shared(wish_list, case), {}, format="json").status_code == 409
    api(user).post(_bought(wish_list, phones))
    assert api().post(_shared(wish_list, case), {}, format="json").status_code == 201


def test_non_conta_tra_quelli_che_restano_e_non_si_rilegge_il_prezzo(
    wish_list, user, other_user, api
):
    bought = WishFactory(wish_list=wish_list, url="https://example.com/a")
    WishFactory(wish_list=wish_list, url="https://example.com/b")
    api(user).post(_bought(wish_list, bought))

    SavedList.objects.create(
        user=other_user, wish_list=wish_list, share_token=wish_list.share_token, title="x"
    )
    [saved] = api(other_user).get("/api/saved-lists").data
    assert saved["item_count"] == 2
    assert saved["free_count"] == 1
    assert ("wish", str(bought.pk)) not in targets_due(10)


def test_la_campanella_lo_mostra_preso(wish_list, user, api):
    wish = WishFactory(wish_list=wish_list)
    PriceWatch.objects.create(user=user, wish=wish)
    client = api(user)
    assert client.get("/api/watches").data[0]["gifted"] is None
    client.post(_bought(wish_list, wish))
    assert client.get("/api/watches").data[0]["gifted"] is True
