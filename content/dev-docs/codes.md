# Redeem codes

**Admin > Codes** creates codes without needing an event.

- Choose the currency: the main currency, or the currency of any event.
- Amount, max uses (how many different players), optional expiry, optional note.
- Leave the code blank for random codes (`CODE-XXXX-XXXX`, 1 to 200 at a time) or type your own.
- Each player can use a code once. Codes can be switched off or deleted.

Players type `/redeem <code>` in game or use the box on the account page. The server tries these codes first, then older event vouchers.
Every redemption is a ledger transaction of type `CODE`.
