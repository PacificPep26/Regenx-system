export const CUT_OFF_MESSAGE = "Your account is paused until the balance is paid";
/** Top-up payments: USDT (Tether) on the Ethereum network, 1 USD = 1 USDT. */
export const TOPUP_USDT_ADDRESS = "0xCbb8C5a7Ab4a39E9aC7296f7621d33AA56264f91";
/** Support WhatsApp number (+84 82 688 8108), digits only for wa.me. */
export const SUPPORT_WHATSAPP = "84826888108";
/** Wise bank-transfer details shown to stores (label, value). Empty = the Wise tab stays hidden until filled. */
export const WISE_PAY_URL = "https://wise.com/pay/business/regenxlabsbiollc"; // Wise payment link (wise.com/pay/...), the same link the Wise QR encodes
/** Extra the store pays on top when sending crypto (covers converting it to USD). Wise pays the plain amount. */
export const CRYPTO_FEE_BPS = 60;
/** Flat exchange fee the store pays on top of a Wise top-up. */
export const WISE_FEE_CENTS = 1000;
export const WISE_DETAILS: { label: string; value: string }[] = [];
export const PRICE_STORE_NAME = "Pure Peptide"; // the store whose wholesale price the Ashton warehouse pays
/** Crypto top-ups are paused: Wise only. Set to true to bring the USDT tab back. */
export const CRYPTO_ENABLED = false;
