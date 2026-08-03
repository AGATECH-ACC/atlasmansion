"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { RiAddLine, RiDeleteBinLine, RiEditLine, RiSave3Line, RiUploadCloud2Line } from "@remixicon/react";

import { FormDialog } from "@/components/onesystem/form-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from "@/components/ui/table";
import {
  type EditableErpRecord,
  getSupabaseSession,
  logSupabaseErpRecordAction,
  saveLocalErpRecords,
  upsertSupabaseErpRecord
} from "@/lib/onesystem/erp-record-store";
import { confirmDestructiveAction } from "@/lib/onesystem/delete-confirmation";
import {
  filterProductCatalog,
  loadLocalProductCatalog,
  mergeProductCatalogRows,
  productCatalogKey,
  productCategories,
  productDisplayName,
  saveLocalProductCatalog,
  seedProductCatalog,
  type ProductCatalogItem
} from "@/lib/onesystem/product-catalog";
import { createBrowserSupabaseClient, hasBrowserSupabaseEnv } from "@/lib/supabase/browser";
import type { Product, ProductCategory } from "@/lib/db/types";

type ProductDraft = {
  id: string;
  remoteId?: string;
  orderCode: string;
  name: string;
  category: string;
  price: string;
  orderFrom: ProductCatalogItem["orderFrom"];
  grabOrderFrom: ProductCatalogItem["grabOrderFrom"];
  imageUrl: string;
  imageFileName: string;
  active: boolean;
};

type ProductSyncResult =
  | { ok: true; rows: ProductCatalogItem[]; status: string }
  | { ok: false; status: string };

const PRODUCT_ROUTE = "/product";
const PRODUCT_SOURCE_TABLES = ["product_categories", "products", "quotation_items", "catering_jobs"];
const orderFromOptions: ProductCatalogItem["orderFrom"][] = ["ALL", "POS_ONLY", "NONE"];

const emptyDraft: ProductDraft = {
  id: "",
  orderCode: "",
  name: "",
  category: "Bakery",
  price: "0",
  orderFrom: "ALL",
  grabOrderFrom: "NONE",
  imageUrl: "",
  imageFileName: "",
  active: true
};

function makeProductId(name: string) {
  const slug = name.toLowerCase().trim().replaceAll(/[^a-z0-9]+/g, "-").replaceAll(/(^-|-$)/g, "");
  return `prod-${slug || Date.now().toString(36)}`;
}

function numberValue(value: string) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function productToDraft(product: ProductCatalogItem): ProductDraft {
  return {
    id: product.id,
    remoteId: product.remoteId,
    orderCode: product.orderCode ?? "",
    name: product.name,
    category: product.category,
    price: String(product.price),
    orderFrom: product.orderFrom,
    grabOrderFrom: product.grabOrderFrom,
    imageUrl: product.imageUrl ?? "",
    imageFileName: product.imageFileName ?? "",
    active: product.active
  };
}

function productDbName(product: ProductCatalogItem) {
  const duplicateName = seedProductCatalog.some((item) => item.id !== product.id && item.name === product.name);
  return duplicateName ? `${product.name} (${product.category})` : product.name;
}

function draftToProduct(draft: ProductDraft): ProductCatalogItem {
  return {
    id: draft.id || makeProductId(draft.name),
    remoteId: draft.remoteId,
    orderCode: draft.orderCode.trim() || null,
    name: draft.name.trim(),
    category: draft.category.trim() || "Bakery",
    price: numberValue(draft.price),
    orderFrom: draft.orderFrom,
    grabOrderFrom: draft.grabOrderFrom,
    imageUrl: draft.imageUrl || null,
    imageFileName: draft.imageFileName || null,
    variants: seedProductCatalog.find((product) => product.id === draft.id)?.variants ?? [],
    active: draft.active
  };
}

function readImageFile(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("load", () => resolve(String(reader.result ?? "")));
    reader.addEventListener("error", () => reject(reader.error ?? new Error("Image upload failed.")));
    reader.readAsDataURL(file);
  });
}

function NativeSelect({
  label,
  value,
  onChange,
  children
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  children: React.ReactNode;
}) {
  return (
    <select
      aria-label={label}
      className="h-9 w-full rounded-4xl border border-input bg-input/30 px-3 text-sm outline-none transition-colors focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
      onChange={(event) => onChange(event.target.value)}
      value={value}
    >
      {children}
    </select>
  );
}

function productSummaryRecord(rows: ProductCatalogItem[]): EditableErpRecord {
  return {
    id: "PRODUCT-CATALOG",
    title: "Product catalog",
    subtitle: `${rows.length} products, ${productCategories(rows).length} categories`,
    status: "Active",
    owner: "Manager",
    nextAction: "Use products in catering quotations",
    editableBy: "Manager",
    lockState: "POS import seed",
    amount: `${rows.filter((product) => product.active).length} active`,
    updatedAt: new Date().toISOString(),
    source: "admin"
  };
}

export function ProductCatalogConsole() {
  const [rows, setRows] = useState<ProductCatalogItem[]>(() => loadLocalProductCatalog());
  const [draft, setDraft] = useState<ProductDraft>(emptyDraft);
  const [query, setQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("All");
  const [formOpen, setFormOpen] = useState(false);
  const [syncStatus, setSyncStatus] = useState(hasBrowserSupabaseEnv() ? "Supabase product catalog sync ready" : "Local product catalog active");
  const imageInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let active = true;
    const localRows = loadLocalProductCatalog();
    setRows(localRows);
    saveLocalErpRecords(PRODUCT_ROUTE, [productSummaryRecord(localRows)]);

    async function loadRemoteProducts() {
      const supabase = createBrowserSupabaseClient();
      const session = supabase ? await getSupabaseSession(supabase) : null;

      if (!supabase || !session) return;

      const [productResult, categoryResult] = await Promise.all([
        supabase.from("products").select("*").order("name", { ascending: true }),
        supabase.from("product_categories").select("*")
      ]);

      if (!active) return;

      if (productResult.error || categoryResult.error) {
        setSyncStatus(`Products not loaded. Supabase read failed: ${productResult.error?.message ?? categoryResult.error?.message}`);
        return;
      }

      const categoryById = new Map((categoryResult.data ?? []).map((category: ProductCategory) => [category.id, category.name]));
      const remoteRows = (productResult.data ?? []).map((product: Product): ProductCatalogItem => {
        const remoteProduct = product as Product & { image_url?: string | null };
        const categoryName = product.category_id ? categoryById.get(product.category_id) ?? "Bakery" : "Bakery";
        const categorySkuPrefix = `${categoryName}-`;
        const visibleName = product.name.endsWith(` (${categoryName})`)
          ? product.name.slice(0, -` (${categoryName})`.length)
          : product.name;
        const unprefixedSku = product.sku?.startsWith(categorySkuPrefix) ? product.sku.slice(categorySkuPrefix.length) : product.sku;
        const seeded = seedProductCatalog.find((item) => productCatalogKey(item) === productCatalogKey({ category: categoryName, orderCode: unprefixedSku ?? null, name: visibleName }));

        return {
          id: seeded?.id ?? makeProductId(product.name),
          remoteId: product.id,
          orderCode: unprefixedSku,
          name: visibleName,
          category: categoryName,
          price: Number(product.default_price ?? 0),
          orderFrom: seeded?.orderFrom ?? "ALL",
          grabOrderFrom: seeded?.grabOrderFrom ?? "NONE",
          imageUrl: remoteProduct.image_url ?? seeded?.imageUrl ?? null,
          imageFileName: remoteProduct.image_url ? `${visibleName} image` : seeded?.imageFileName ?? null,
          variants: seeded?.variants ?? [],
          active: product.active
        };
      });

      if (remoteRows.length) {
        const mergedRows = mergeProductCatalogRows(remoteRows);
        setRows(mergedRows);
        saveLocalProductCatalog(mergedRows);
        saveLocalErpRecords(PRODUCT_ROUTE, [productSummaryRecord(mergedRows)]);
        setSyncStatus("Product catalog merged with Supabase products");
      }
    }

    void loadRemoteProducts();

    return () => {
      active = false;
    };
  }, []);

  const categories = useMemo(() => productCategories(rows), [rows]);
  const filteredRows = useMemo(() => {
    const filtered = categoryFilter === "All" ? rows : rows.filter((product) => product.category === categoryFilter);
    return filterProductCatalog(filtered, query);
  }, [categoryFilter, query, rows]);
  const activeProducts = rows.filter((product) => product.active).length;
  const cateringProducts = rows.filter((product) => product.category === "Catering" || product.category === "Gift Box" || product.category === "Whole Cake").length;

  function persist(nextRows: ProductCatalogItem[], status: string) {
    setRows(nextRows);
    saveLocalProductCatalog(nextRows);
    saveLocalErpRecords(PRODUCT_ROUTE, [productSummaryRecord(nextRows)]);
    setSyncStatus(status);
  }

  function updateDraft(field: keyof ProductDraft, value: string | boolean) {
    setDraft((current) => ({ ...current, [field]: value }));
  }

  function openImagePicker() {
    imageInputRef.current?.click();
  }

  async function updateProductImage(file: File | null) {
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      setSyncStatus("Product image not added. Please choose an image file.");
      return;
    }

    if (file.size > 2_500_000) {
      setSyncStatus("Product image not added. Use an image below 2.5 MB.");
      return;
    }

    try {
      const imageUrl = await readImageFile(file);
      setDraft((current) => ({
        ...current,
        imageUrl,
        imageFileName: file.name
      }));
      setSyncStatus("Product image ready to save.");
    } catch {
      setSyncStatus("Product image not added. Upload preview could not be read.");
    }
  }

  function removeProductImage() {
    setDraft((current) => ({ ...current, imageUrl: "", imageFileName: "" }));
    setSyncStatus("Product image removed from draft.");
  }

  function openCreateProduct() {
    setDraft(emptyDraft);
    setFormOpen(true);
  }

  function editProduct(product: ProductCatalogItem) {
    setDraft(productToDraft(product));
    setFormOpen(true);
  }

  function closeProductForm() {
    setDraft(emptyDraft);
    setFormOpen(false);
  }

  async function syncRowsToSupabase(nextRows: ProductCatalogItem[], action: string): Promise<ProductSyncResult> {
    const supabase = createBrowserSupabaseClient();
    const session = supabase ? await getSupabaseSession(supabase) : null;

    if (!supabase || !session) {
      return { ok: false, status: "Sign in to sync products to Supabase." };
    }

    const categoryIdByName = new Map<string, string>();

    for (const categoryName of productCategories(nextRows)) {
      const { data: existingCategory, error: categoryLookupError } = await supabase
        .from("product_categories")
        .select("id")
        .eq("name", categoryName)
        .maybeSingle();

      if (categoryLookupError) {
        return { ok: false, status: `Supabase product_categories lookup failed: ${categoryLookupError.message}` };
      }

      if (existingCategory?.id) {
        categoryIdByName.set(categoryName, String(existingCategory.id));
        continue;
      }

      const reportingGroup = categoryName === "Gift Box" ? "gift" : categoryName === "Catering" ? "catering" : "bakery";
      const { data: createdCategory, error: categoryInsertError } = await supabase
        .from("product_categories")
        .insert({ name: categoryName, reporting_group: reportingGroup })
        .select()
        .single();

      if (categoryInsertError || !createdCategory?.id) {
        return { ok: false, status: `Supabase product_categories insert failed: ${categoryInsertError?.message ?? "No category row returned."}` };
      }

      categoryIdByName.set(categoryName, String(createdCategory.id));
    }

    const syncedRows: ProductCatalogItem[] = [];

    for (const product of nextRows) {
      const payload = {
        category_id: categoryIdByName.get(product.category) ?? null,
        name: productDbName(product),
        sku: product.orderCode ? `${product.category}-${product.orderCode}` : null,
        default_price: product.price,
        image_url: product.imageUrl ?? null,
        active: product.active
      };

      let result = product.remoteId
        ? await supabase.from("products").update(payload).eq("id", product.remoteId).select().single()
        : await supabase.from("products").upsert(payload, { onConflict: "name" }).select().single();

      if (result.error?.message.includes("image_url")) {
        const payloadWithoutImage = {
          category_id: payload.category_id,
          name: payload.name,
          sku: payload.sku,
          default_price: payload.default_price,
          active: payload.active
        };
        result = product.remoteId
          ? await supabase.from("products").update(payloadWithoutImage).eq("id", product.remoteId).select().single()
          : await supabase.from("products").upsert(payloadWithoutImage, { onConflict: "name" }).select().single();
      }

      if (result.error || !result.data?.id) {
        return { ok: false, status: `Supabase products write failed: ${result.error?.message ?? "No product row returned."}` };
      }

      syncedRows.push({ ...product, remoteId: String(result.data.id) });
    }

    const record = productSummaryRecord(syncedRows);
    const routeResult = await upsertSupabaseErpRecord(supabase, PRODUCT_ROUTE, record, PRODUCT_SOURCE_TABLES);

    if (routeResult.ok) {
      await logSupabaseErpRecordAction(supabase, PRODUCT_ROUTE, action, record, PRODUCT_SOURCE_TABLES);
    }

    return routeResult.ok
      ? { ok: true, rows: syncedRows, status: "Product catalog synced to Supabase products" }
      : { ok: true, rows: syncedRows, status: `Products synced. Route summary pending: ${routeResult.status}` };
  }

  async function saveProduct() {
    const product = draftToProduct(draft);

    if (!product.name) {
      setSyncStatus("Product not saved. Name is required.");
      return;
    }

    const nextRows = draft.id
      ? rows.map((row) => (row.id === draft.id ? product : row))
      : [product, ...rows];
    const syncResult = await syncRowsToSupabase(nextRows, "product_saved");

    if (syncResult.ok && "rows" in syncResult) {
      persist(syncResult.rows, syncResult.status);
    } else {
      persist(nextRows, `Product saved locally. ${syncResult.status}`);
    }

    closeProductForm();
  }

  async function deleteProduct(product: ProductCatalogItem) {
    if (!(await confirmDestructiveAction({ itemName: `product ${productDisplayName(product)}` }))) return;

    const nextRows = rows.filter((row) => row.id !== product.id);
    const supabase = createBrowserSupabaseClient();
    const session = supabase ? await getSupabaseSession(supabase) : null;

    if (supabase && session && product.remoteId) {
      const { error } = await supabase.from("products").delete().eq("id", product.remoteId);

      if (error) {
        setSyncStatus(`Product not deleted. Supabase products delete failed: ${error.message}`);
        return;
      }
    }

    persist(nextRows, "Product removed from catalog.");
  }

  async function seedSupabaseProducts() {
    setSyncStatus("Syncing seeded POS products to Supabase...");
    const result = await syncRowsToSupabase(rows, "product_catalog_seeded");

    if (result.ok && "rows" in result) {
      persist(result.rows, result.status);
      return;
    }

    setSyncStatus(result.status);
  }

  function resetSeedCatalog() {
    persist(seedProductCatalog, "Seeded POS product catalog restored locally.");
  }

  return (
    <Card className="rounded-[1.75rem]" data-testid="product-catalog-console">
      <CardHeader>
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <CardTitle>Product Catalog</CardTitle>
            <CardDescription>Manage the POS product list used by sales, catering quotations and production.</CardDescription>
          </div>
          <Badge className="w-fit" variant="secondary">{syncStatus}</Badge>
        </div>
      </CardHeader>
      <CardContent className="grid gap-6">
        <section className="grid gap-4 md:grid-cols-4">
          <div className="rounded-2xl bg-muted/50 p-4">
            <p className="text-sm text-muted-foreground">Products</p>
            <p className="text-3xl font-semibold">{rows.length}</p>
          </div>
          <div className="rounded-2xl bg-muted/50 p-4">
            <p className="text-sm text-muted-foreground">Active</p>
            <p className="text-3xl font-semibold">{activeProducts}</p>
          </div>
          <div className="rounded-2xl bg-muted/50 p-4">
            <p className="text-sm text-muted-foreground">Categories</p>
            <p className="text-3xl font-semibold">{categories.length}</p>
          </div>
          <div className="rounded-2xl bg-muted/50 p-4">
            <p className="text-sm text-muted-foreground">Catering ready</p>
            <p className="text-3xl font-semibold">{cateringProducts}</p>
          </div>
        </section>

        <FormDialog
          badge={draft.id ? "Edit product" : "Create product"}
          closeLabel="Close product form"
          description="Create or update a product used by sales and catering quotation line items."
          onClose={closeProductForm}
          open={formOpen}
          title={draft.id ? "Edit product" : "Create product"}
          widthClassName="max-w-4xl"
        >
          <section className="grid gap-5 rounded-2xl border bg-muted/20 p-4 lg:grid-cols-[220px_minmax(0,1fr)]">
            <div className="grid content-start gap-3">
              <button
                aria-label={draft.imageUrl ? "Replace product image" : "Upload product image"}
                className="group overflow-hidden rounded-2xl border bg-background text-left transition-colors hover:border-primary/60 focus-visible:border-ring focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                onClick={openImagePicker}
                type="button"
              >
                {draft.imageUrl ? (
                  <img
                    alt={`${draft.name || "Product"} preview`}
                    className="aspect-square w-full object-cover"
                    src={draft.imageUrl}
                  />
                ) : (
                  <div className="flex aspect-square flex-col items-center justify-center gap-2 bg-muted/50 px-4 text-center text-sm text-muted-foreground transition-colors group-hover:bg-muted">
                    <RiUploadCloud2Line className="size-5" />
                    <span>No product image</span>
                  </div>
                )}
              </button>
              <Input
                accept="image/*"
                aria-label="Upload product image"
                className="sr-only"
                data-testid="product-image-input"
                onChange={(event) => {
                  const file = event.target.files?.[0] ?? null;
                  event.target.value = "";
                  void updateProductImage(file);
                }}
                ref={imageInputRef}
                type="file"
              />
              <Button className="gap-2 rounded-4xl border-dashed" onClick={openImagePicker} type="button" variant="outline">
                <RiUploadCloud2Line className="size-4" />
                <span>{draft.imageUrl ? "Replace image" : "Upload image"}</span>
              </Button>
              <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                <span className="min-w-0 truncate">{draft.imageFileName || "JPG, PNG or WebP"}</span>
                {draft.imageUrl ? (
                  <Button className="text-destructive" onClick={removeProductImage} size="xs" type="button" variant="outline">
                    Remove
                  </Button>
                ) : null}
              </div>
            </div>

            <div className="grid min-w-0 content-start gap-4">
              <div className="grid gap-3 rounded-2xl border bg-background/70 p-4">
                <div>
                  <h4 className="font-semibold">Product details</h4>
                  <p className="text-sm text-muted-foreground">Name, order code, category and default selling price.</p>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="grid gap-1 text-sm font-medium">
                    <span>Product name</span>
                    <Input aria-label="Product name" onChange={(event) => updateDraft("name", event.target.value)} placeholder="Black coffee" value={draft.name} />
                  </label>
                  <label className="grid gap-1 text-sm font-medium">
                    <span>Order code</span>
                    <Input aria-label="Product order code" onChange={(event) => updateDraft("orderCode", event.target.value)} placeholder="B01" value={draft.orderCode} />
                  </label>
                  <label className="grid gap-1 text-sm font-medium">
                    <span>Category</span>
                    <Input aria-label="Product category" onChange={(event) => updateDraft("category", event.target.value)} placeholder="Beverages" value={draft.category} />
                  </label>
                  <label className="grid gap-1 text-sm font-medium">
                    <span>Price</span>
                    <Input aria-label="Product price" onChange={(event) => updateDraft("price", event.target.value)} placeholder="11" value={draft.price} />
                  </label>
                </div>
              </div>

              <div className="grid gap-3 rounded-2xl border bg-background/70 p-4">
                <div>
                  <h4 className="font-semibold">Availability</h4>
                  <p className="text-sm text-muted-foreground">Control where this item appears and whether it can be used.</p>
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                  <label className="grid gap-1 text-sm font-medium">
                    <span>POS order</span>
                    <NativeSelect label="POS order availability" onChange={(value) => updateDraft("orderFrom", value as ProductCatalogItem["orderFrom"])} value={draft.orderFrom}>
                      {orderFromOptions.map((option) => <option key={option} value={option}>{option}</option>)}
                    </NativeSelect>
                  </label>
                  <label className="grid gap-1 text-sm font-medium">
                    <span>Grab order</span>
                    <NativeSelect label="Grab order availability" onChange={(value) => updateDraft("grabOrderFrom", value as ProductCatalogItem["grabOrderFrom"])} value={draft.grabOrderFrom}>
                      {orderFromOptions.map((option) => <option key={option} value={option}>{option}</option>)}
                    </NativeSelect>
                  </label>
                  <label className="flex min-h-9 items-center gap-2 self-end rounded-4xl border border-input bg-input/30 px-3 text-sm font-medium">
                    <input checked={draft.active} onChange={(event) => updateDraft("active", event.target.checked)} type="checkbox" />
                    Active
                  </label>
                </div>
              </div>

              <div className="flex flex-col-reverse gap-2 border-t pt-4 sm:flex-row sm:justify-end">
                <Button onClick={closeProductForm} type="button" variant="outline">Cancel</Button>
                <Button className="gap-2" onClick={() => void saveProduct()} type="button">
                  {draft.id ? <RiSave3Line className="size-4" /> : <RiAddLine className="size-4" />}
                  {draft.id ? "Save product" : "Create product"}
                </Button>
              </div>
            </div>
          </section>
        </FormDialog>

        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h3 className="font-semibold">POS products</h3>
            <p className="text-sm text-muted-foreground">Seeded from the uploaded menu, addon and localization workbooks.</p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <Button className="gap-2" onClick={openCreateProduct} type="button"><RiAddLine className="size-4" /> Add product</Button>
            <Button className="gap-2" onClick={() => void seedSupabaseProducts()} type="button" variant="outline"><RiUploadCloud2Line className="size-4" /> Sync seed</Button>
            <Button onClick={resetSeedCatalog} type="button" variant="outline">Restore seed</Button>
            <NativeSelect label="Product category filter" onChange={setCategoryFilter} value={categoryFilter}>
              <option value="All">All categories</option>
              {categories.map((category) => <option key={category} value={category}>{category}</option>)}
            </NativeSelect>
            <Input aria-label="Search product catalog" className="h-9 sm:w-72" onChange={(event) => setQuery(event.target.value)} placeholder="Search products" value={query} />
          </div>
        </div>

        <div className="grid gap-3 md:hidden">
          {filteredRows.map((product) => (
            <div className="rounded-2xl border bg-background p-4" key={`mobile-${product.id}`}>
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-start gap-3">
                  {product.imageUrl ? (
                    <img alt="" className="size-14 rounded-xl border object-cover" src={product.imageUrl} />
                  ) : (
                    <div className="flex size-14 shrink-0 items-center justify-center rounded-xl border bg-muted/50 text-xs text-muted-foreground">No image</div>
                  )}
                  <div className="min-w-0">
                    <div className="font-medium">{productDisplayName(product)}</div>
                    <p className="text-xs text-muted-foreground">{product.category} - RM {product.price}</p>
                  </div>
                </div>
                <Badge variant="secondary">{product.active ? "Active" : "Inactive"}</Badge>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <Button onClick={() => editProduct(product)} size="sm" type="button" variant="outline"><RiEditLine className="size-4" /> Edit</Button>
                <Button className="text-destructive" onClick={() => void deleteProduct(product)} size="sm" type="button" variant="outline"><RiDeleteBinLine className="size-4" /></Button>
              </div>
            </div>
          ))}
        </div>

        <div className="hidden rounded-2xl border bg-background md:block">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Product</TableHead>
                <TableHead>Category</TableHead>
                <TableHead>Price</TableHead>
                <TableHead>Channel</TableHead>
                <TableHead>Variants</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredRows.map((product) => (
                <TableRow key={product.id}>
                  <TableCell>
                    <div className="flex items-center gap-3">
                      {product.imageUrl ? (
                        <img alt="" className="size-11 rounded-xl border object-cover" src={product.imageUrl} />
                      ) : (
                        <div className="flex size-11 shrink-0 items-center justify-center rounded-xl border bg-muted/50 text-[10px] text-muted-foreground">No image</div>
                      )}
                      <div>
                        <span className="font-medium">{product.name}</span>
                        <p className="text-xs text-muted-foreground">{product.orderCode || "No order code"}</p>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell>{product.category}</TableCell>
                  <TableCell>RM {product.price}</TableCell>
                  <TableCell>
                    <span>{product.orderFrom}</span>
                    <p className="text-xs text-muted-foreground">Grab {product.grabOrderFrom}</p>
                  </TableCell>
                  <TableCell>{product.variants.length ? `${product.variants.length} variants` : "Base item"}</TableCell>
                  <TableCell><Badge variant="secondary">{product.active ? "Active" : "Inactive"}</Badge></TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-2">
                      <Button onClick={() => editProduct(product)} size="sm" type="button" variant="outline"><RiEditLine className="size-4" /> Edit</Button>
                      <Button className="text-destructive" onClick={() => void deleteProduct(product)} size="sm" type="button" variant="outline"><RiDeleteBinLine className="size-4" /></Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </CardContent>
    </Card>
  );
}
