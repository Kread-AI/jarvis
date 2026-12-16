"""Watch-only crypto wallets: a public receiving address, its balance and what that is worth.

Jarvis never needs a recovery phrase or private key, refuses one if it is typed in, and cannot move coins.
Reading a balance sends only the public address to a public blockchain service.
"""
import json
import re
import urllib.request

COINS = {"btc": ("Bitcoin", "BTC"), "eth": ("Ethereum", "ETH"), "sol": ("Solana", "SOL")}
BASE58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"
ADDRESS = {
    "btc": re.compile(rf"bc1[a-z0-9]{{25,87}}|[13][{BASE58}]{{25,34}}"),
    "eth": re.compile(r"0x[0-9a-fA-F]{40}"),
    "sol": re.compile(rf"[{BASE58}]{{32,44}}"),
}
# Private keys: raw hex, Bitcoin WIF, extended private keys and Solana's long exported key.
PRIVATE = re.compile(rf"(0x)?[0-9a-fA-F]{{64}}|[5KL][{BASE58}]{{50,51}}|[xyz]prv[{BASE58}]{{50,}}|[{BASE58}]{{80,90}}")
SECRET_WARNING = ("That looks like a recovery phrase or private key. Never type that anywhere. "
                  "Jarvis only needs the public receiving address, and nothing was saved.")


def check_address(chain, value):
    """The address, if it is a public one for that coin."""
    text = str(value or "").strip()
    if len(re.split(r"[\s,]+", text)) >= 11 or PRIVATE.fullmatch(text) or text.startswith("["):
        raise ValueError(SECRET_WARNING)
    if chain not in COINS:
        raise ValueError("Pick a coin.")
    if not ADDRESS[chain].fullmatch(text):
        raise ValueError(f"That is not a {COINS[chain][0]} receiving address.")
    return text


def _fetch(url, body=None):
    request = urllib.request.Request(url, data=json.dumps(body).encode() if body else None,
                                     headers={"User-Agent": "wallet-balance/1.0", "Content-Type": "application/json"})
    with urllib.request.urlopen(request, timeout=10) as response:
        return json.load(response)


def _amount(chain, address, fetch):
    """How many coins sit at the address."""
    if chain == "btc":
        found = fetch(f"https://mempool.space/api/address/{address}")
        return sum(found[key]["funded_txo_sum"] - found[key]["spent_txo_sum"]
                   for key in ("chain_stats", "mempool_stats")) / 1e8
    if chain == "eth":
        found = fetch("https://ethereum-rpc.publicnode.com",
                      {"jsonrpc": "2.0", "id": 1, "method": "eth_getBalance", "params": [address, "latest"]})
        return int(found["result"], 16) / 1e18
    found = fetch("https://api.mainnet-beta.solana.com",
                  {"jsonrpc": "2.0", "id": 1, "method": "getBalance", "params": [address]})
    return found["result"]["value"] / 1e9


def look_up(chain, address, fetch=_fetch):
    """{"amount", "price", "value_cents"} for one wallet, or {"error"} if a service did not answer."""
    try:
        amount = _amount(chain, address, fetch)
        price = float(fetch(f"https://api.coinbase.com/v2/prices/{COINS[chain][1]}-USD/spot")["data"]["amount"])
        return {"amount": f"{amount:.8f}".rstrip("0").rstrip(".") or "0", "price": f"{price:.2f}",
                "value_cents": round(amount * price * 100)}
    except (OSError, ValueError, KeyError, TypeError):
        return {"error": "Could not read the balance just now. Try Refresh again later."}
