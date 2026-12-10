import sys
import types
import unittest
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

if "psycopg" not in sys.modules:
    sys.modules["psycopg"] = types.ModuleType("psycopg")

from app.modern import crypto_gateway
from app.modern.rate_limit import SlidingWindowRateLimiter


class RateLimiterTests(unittest.TestCase):
    def test_sliding_window_blocks_and_recovers(self):
        limiter = SlidingWindowRateLimiter(max_requests=3, window_seconds=10.0)
        self.assertEqual(limiter.allow("ip:1", now=0.0), (True, 0))
        self.assertEqual(limiter.allow("ip:1", now=1.0), (True, 0))
        self.assertEqual(limiter.allow("ip:1", now=2.0), (True, 0))

        allowed, retry_after = limiter.allow("ip:1", now=3.0)
        self.assertFalse(allowed)
        self.assertGreaterEqual(retry_after, 7)

        # After window expires, requests are allowed again
        self.assertEqual(limiter.allow("ip:1", now=11.0), (True, 0))


class Trc20VerifierTests(unittest.TestCase):
    def _invoice(self, amount_kop=1900, inv_id="INV-TEST1"):
        return {"id": inv_id, "amount_kop": amount_kop}

    def test_valid_confirmed_trc20_transfer(self):
        wallet = "TTestWallet123"
        mock_data = {
            "data": [
                {
                    "transaction_id": "tx_valid_1",
                    "to": wallet,
                    "value": "19000000",  # 19.0 USDT (6 decimals)
                    "token_info": {"address": crypto_gateway.USDT_TRC20_CONTRACT, "decimals": 6},
                }
            ]
        }
        with patch.object(crypto_gateway, "get_setting", side_effect=lambda k: wallet if k == "usdt_trc20" else "0"), \
             patch.object(crypto_gateway, "get_number", return_value=0.0), \
             patch.object(crypto_gateway, "one", return_value=None):
            res = crypto_gateway.verify_trc20_onchain(self._invoice(), fetcher=lambda u, h: mock_data)
        self.assertTrue(res["ok"])
        self.assertEqual(res["txid"], "tx_valid_1")
        self.assertEqual(res["amountUsdt"], 19.0)

    def test_rejects_underpaid_or_replayed_txid(self):
        wallet = "TTestWallet123"
        mock_data = {
            "data": [
                {
                    "transaction_id": "tx_underpaid",
                    "to": wallet,
                    "value": "5000000",  # 5.0 USDT < 19.0 USDT
                    "token_info": {"address": crypto_gateway.USDT_TRC20_CONTRACT, "decimals": 6},
                },
                {
                    "transaction_id": "tx_replayed",
                    "to": wallet,
                    "value": "19000000",
                    "token_info": {"address": crypto_gateway.USDT_TRC20_CONTRACT, "decimals": 6},
                },
            ]
        }
        with patch.object(crypto_gateway, "get_setting", side_effect=lambda k: wallet if k == "usdt_trc20" else "0"), \
             patch.object(crypto_gateway, "get_number", return_value=0.0), \
             patch.object(crypto_gateway, "one", return_value={"id": "INV-OTHER"}):
            res = crypto_gateway.verify_trc20_onchain(self._invoice(), fetcher=lambda u, h: mock_data)
        self.assertFalse(res["ok"])


if __name__ == "__main__":
    unittest.main()
