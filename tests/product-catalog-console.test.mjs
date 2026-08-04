import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const productPageSource = () => fs.readFileSync("app/(dashboard)/product/page.tsx", "utf8");
const productConsoleSource = () => fs.readFileSync("components/onesystem/product-catalog-console.tsx", "utf8");
const productSeedSource = () => fs.readFileSync("lib/onesystem/product-catalog.ts", "utf8");
const erpRoutesSource = () => fs.readFileSync("data/erp-routes.ts", "utf8");
const schemaSource = () => fs.readFileSync("supabase/schema.sql", "utf8");
const dbTypesSource = () => fs.readFileSync("lib/db/types.ts", "utf8");

test("Product page renders the product catalog console under Sales", () => {
  const source = productPageSource();

  assert.equal(source.includes("ProductCatalogConsole"), true);
  assert.equal(source.includes('activeHref="/product"'), true);
  assert.equal(source.includes("POS menu export"), true);
});

test("Product catalog seed contains the uploaded POS product set", () => {
  const source = productSeedSource();
  const productRows = source.match(/\{ id: "prod-[^\n]+active: true \}/g) ?? [];

  for (const token of [
    "seedProductCatalog",
    "seedProductAddonGroups",
    "mergeProductCatalogRows",
    "Packages RM20",
    "Packages RM30",
    "Full Moon Gift Box (Premium)",
    "Wedding Cookies Box",
    "Croissants au Beurre",
    "Strawberry Shortcake",
    "filterProductCatalog",
    "PRODUCT_CATALOG_STORAGE_KEY"
  ]) {
    assert.equal(source.includes(token), true, `${token} should be present`);
  }

  assert.equal(productRows.length, 81, "seed should include all 81 uploaded POS products");
});

test("Product catalog console manages products and syncs to Supabase tables", () => {
  const source = productConsoleSource();

  for (const token of [
    "Product Catalog",
    "POS products",
    "Add product",
    ".from(\"product_categories\")",
    ".from(\"products\")",
    "upsertSupabaseErpRecord",
    "PRODUCT_SOURCE_TABLES",
    "Search product catalog"
  ]) {
    assert.equal(source.includes(token), true, `${token} should be present`);
  }

  assert.equal(source.includes("Sync seed"), false);
  assert.equal(source.includes("Restore seed"), false);
  assert.equal(source.includes("seedSupabaseProducts"), false);
  assert.equal(source.includes("resetSeedCatalog"), false);
  assert.equal(source.includes('key={`mobile-${productCatalogKey(product)}`}'), true);
  assert.equal(source.includes('key={productCatalogKey(product)}'), true);
});

test("Product catalog form uploads and previews product images", () => {
  const source = productConsoleSource();
  const seedSource = productSeedSource();
  const schema = schemaSource();
  const dbTypes = dbTypesSource();

  for (const token of [
    "imageUrl",
    "imageFileName",
    "readImageFile",
    "updateProductImage",
    "Upload image",
    "Replace image",
    "product-image-input",
    "accept=\"image/*\"",
    "No product image",
    "image_url"
  ]) {
    assert.equal(source.includes(token), true, `${token} should be present`);
  }

  assert.equal(seedSource.includes("imageUrl?: string | null"), true);
  assert.equal(schema.includes("alter table products add column if not exists image_url text"), true);
  assert.equal(dbTypes.includes("image_url: string | null"), true);
});

test("ERP route map includes the product catalog workflow", () => {
  const source = erpRoutesSource();

  for (const token of [
    '"/product"',
    "Product Catalog",
    "POS product master",
    "Import POS menu",
    "Select in catering",
    "Create quotation line"
  ]) {
    assert.equal(source.includes(token), true, `${token} should be present`);
  }
});
