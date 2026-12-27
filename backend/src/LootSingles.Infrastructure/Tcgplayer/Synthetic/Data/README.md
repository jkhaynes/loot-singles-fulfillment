# Synthetic TCGplayer fixtures

These files now live in Infrastructure as embedded resources and also feed local Development runs (feature 021), not only the tests.

Every file here is **synthetic**: written by hand from TCGplayer's published v1.39.0 schema (see `specs/020-tcgplayer-api-import/contracts/tcgplayer-upstream.md`), with invented values only. That the shipping address sits inside the customer was also confirmed by the owner, who described which fields a live order has without sharing any values (2026-12-27). None of it is a recording of a live response.

Why: the TCGplayer API agreement forbids putting API data into third-party generative AI tools, including AI coding assistants (CLAUDE.md, "TCGplayer API Agreement"; research.md section 4f). Real responses must never be pasted, saved or copied into this folder. Order numbers are `SYN-NNNN-A1`, SKUs are `70000nn`, product ids are `80000nn`, and names are invented.

Internal consistency: order numbers in the search pages match `order-details.json`, and the ten open ones match the `items-*` files; SKUs in the `items-*` files match `skus.json` (except the deliberately unknown one); product ids in `skus.json` match `products.json`.

Counting rules the fixtures follow: `productCount` in order details is the sum of line quantities (units); `totalItems` on an items endpoint counts lines; `totalItems` on the search endpoint counts orders.

| File | Purpose |
|---|---|
| `stores-self.json` | `GET /stores/self`: the `sellerKey` (store key). |
| `manifest.json` | Orders manifest: `orderStatusTypes` (`Processing` 1, `Ready To Ship` 2, `Delivered` 4, …), `orderPickupStatusTypes` (`Received` 1, `Picked Up` 4, …), `orderDeliveryTypes` (`InStorePickup` 4) and `orderTypes` (`Normal` 1, `Direct` 2). |
| `search-page1.json` | Order search with all three filters, first page (offset 0): 5 order numbers, `totalItems` 10. |
| `search-page2.json` | Order search with all three filters, second page (offset 5): 5 order numbers, `totalItems` 10. |
| `order-details.json` | Order details for all 16 orders, with invented `customer` (which holds the `shippingAddress`, as TCGplayer sends it) and `orderValue` objects. Of these, only the shipping address's `firstName` and `lastName`, or the customer's own when it has none, are read and stored (feature 026); the email and everything else must never be (SC-004). Each customer has a different invented name; `SYN-0008-A1` has none, `SYN-0003-A1` a very long one, `SYN-0001-A1` was bought by somebody else, whose name is not read, `SYN-0005-A1` has a blank buyer's name, and the pickup `SYN-0014-A1` has no shipping address. Each row carries `orderStatusTypeId`, `orderDeliveryTypeId`, `orderPickupStatusTypeId` (null or absent on shipped orders) and `orderTypeId`, and an `orderedOn` date with no time zone, as the published schema leaves it unstated; the import binds only `orderStatusTypeId`, `orderPickupStatusTypeId`, `orderDeliveryTypeId`, `productCount`, `orderedOn` and the customer's name. `SYN-0003-A1` has no `orderedOn` and `SYN-0004-A1` has one that isn't a date. `SYN-0015-A1` has no delivery type and, like the leaked orders, no `items-*` file; it is only listed by tests that ask for it. The integration stub's search filters on them. `SYN-0001-A1` to `SYN-0010-A1` are shipping orders in Ready To Ship. `SYN-0014-A1` is an in-store pickup order that is Received (order status Processing). `SYN-0016-A1` is a shipping order in Processing, left out unless Processing is chosen. `SYN-0006-A1` has `productCount` 5 against a line quantity of 2. |
| (leaked orders) | `SYN-0011-A1` (shipped, Delivered), `SYN-0012-A1` (in-store pickup, Picked Up, order status Processing) and `SYN-0013-A1` (Direct, Ready To Ship) are **not open**. TCGplayer's search filters are each partial (contracts/tcgplayer-upstream.md), so a search missing the order-status, pickup-status or order-type filter respectively would return one; `SyntheticTcgplayerHandler` models that. Orders 11 and 12 are finished, so an update closes them when they are already here; a test changes any other order's status with `SyntheticTcgplayerHandler.Edit`. A correct search never returns them, so they have no `items-*` file. |
| `items-normal.json` | `SYN-0001-A1` and `SYN-0016-A1`: one ordinary line. |
| `items-quantity-greater-than-one.json` | `SYN-0002-A1`: lines with quantities 1 and 2 (productCount 3). |
| `items-foil.json` | `SYN-0003-A1`: a foil line as live data reports it: condition "Near Mint Foil", printing "Foil", `isFoil` true. |
| `items-non-english.json` | `SYN-0004-A1`: a Japanese line. |
| `items-paged-page1.json` | `SYN-0005-A1` and `SYN-0014-A1` items, first page: 2 lines, `totalItems` 3. |
| `items-paged-page2.json` | `SYN-0005-A1` and `SYN-0014-A1` items, second page: the third line. |
| `items-count-mismatch.json` | `SYN-0006-A1`: one line of quantity 2, while order details say `productCount` 5. |
| `items-missing-product-name.json` | `SYN-0007-A1`: a line with no `productName`. |
| `items-normal-printing-lightly-played.json` | `SYN-0008-A1`: printing "Normal" with condition "Lightly Played". |
| `items-sealed.json` | `SYN-0009-A1`: an invented sealed booster box whose catalog product has no `Number`. |
| `items-catalog-not-found.json` | `SYN-0010-A1`: one line whose SKU (7000099) is unknown to the catalog, and one whose product (8000011) is. |
| `skus.json` | `GET /catalog/skus/...`: SKU to product id; 7000099 is reported in `errors` as not found. |
| `products.json` | `GET /catalog/products/...?getExtendedFields=true`: image, `Rarity` and `Number` entries; the sealed box (8000013) has no `Number`; 8000011 is reported in `errors` as not found. |
