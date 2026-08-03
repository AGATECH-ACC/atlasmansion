import { OneSystemShell } from "@/components/onesystem/app-shell";
import { ProductCatalogConsole } from "@/components/onesystem/product-catalog-console";

export default function ProductPage() {
  return (
    <OneSystemShell
      activeHref="/product"
      title="Product Catalog"
      description="Manage products seeded from the POS menu export for sales, catering quotations and production."
    >
      <ProductCatalogConsole />
    </OneSystemShell>
  );
}
