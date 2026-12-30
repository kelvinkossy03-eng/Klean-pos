'use client'

import { useMemo, useState } from 'react'
import { BookOpen, Pencil, Plus, Search, Trash2 } from 'lucide-react'
import { usePos } from '@/components/pos/app-context'
import { Button, Card, EmptyState, Field, Modal, Pill, SectionHeading, SelectInput, TextInput, Toggle } from '@/components/pos/ui'
import { formatNaira } from '@/lib/pos/format'
import { getBusinessMode, getItemBarcode, getVisibleItemTags, withItemBarcode } from '@/lib/pos/business'
import {
  FULFILLMENT_LABELS,
  STATION_LABELS,
  type Fulfillment,
  type MenuOptionGroup,
  type PosCategory,
  type PosMenuItem,
  type Station,
} from '@/lib/pos/types'

interface ItemDraft {
  id?: number
  categoryId: number
  name: string
  description: string
  priceNaira: string
  station: Station
  fulfillment: Fulfillment
  prepMinutes: string
  tags: string
  barcode: string
  available: boolean
  featured: boolean
  trackStock: boolean
  stock: string
  options: MenuOptionGroup[]
}

export function MenuView() {
  const { catalog, adminPost, notify, refreshCatalog, openView } = usePos()
  const businessType = catalog?.settings.restaurant.businessType ?? 'restaurant'
  const businessMode = getBusinessMode(businessType)
  const [categoryFilter, setCategoryFilter] = useState<number | 'all'>('all')
  const [search, setSearch] = useState('')
  const [busy, setBusy] = useState(false)

  const [itemDialogOpen, setItemDialogOpen] = useState(false)
  const [itemDraft, setItemDraft] = useState<ItemDraft | null>(null)
  const [deleteItem, setDeleteItem] = useState<PosMenuItem | null>(null)

  const [categoryDialogOpen, setCategoryDialogOpen] = useState(false)
  const [categoryDraft, setCategoryDraft] = useState({ id: undefined as number | undefined, name: '', description: '', stationDefault: 'kitchen' as Station, active: true })
  const [deleteCategory, setDeleteCategory] = useState<PosCategory | null>(null)

  const categories = catalog?.categories ?? []
  const items = catalog?.items ?? []

  const filteredItems = useMemo(() => {
    const query = search.trim().toLowerCase()
    return items.filter((item) => {
      if (categoryFilter !== 'all' && item.categoryId !== categoryFilter) return false
      if (!query) return true
      return item.name.toLowerCase().includes(query) || item.tags.some((tag) => tag.toLowerCase().includes(query))
    })
  }, [items, categoryFilter, search])

  if (!catalog) return null

  function openNewItem() {
    setItemDraft({
      categoryId: typeof categoryFilter === 'number' ? categoryFilter : (categories[0]?.id ?? 0),
      name: '',
      description: '',
      priceNaira: '',
      station: 'kitchen',
      fulfillment: businessMode.hospitality ? 'made_to_order' : 'ready',
      prepMinutes: '15',
      tags: '',
      barcode: '',
      available: true,
      featured: false,
      trackStock: !businessMode.hospitality,
      stock: '0',
      options: [],
    })
    setItemDialogOpen(true)
  }

  function openEditItem(item: PosMenuItem) {
    setItemDraft({
      id: item.id,
      categoryId: item.categoryId,
      name: item.name,
      description: item.description,
      priceNaira: String(item.priceNaira),
      station: item.station,
      fulfillment: item.fulfillment,
      prepMinutes: String(item.prepMinutes),
      tags: getVisibleItemTags(item.tags).join(', '),
      barcode: getItemBarcode(item.tags),
      available: item.available,
      featured: item.featured,
      trackStock: item.trackStock,
      stock: item.stock != null ? String(item.stock) : '0',
      options: item.options,
    })
    setItemDialogOpen(true)
  }

  async function saveItem() {
    if (!itemDraft) return
    if (itemDraft.name.trim().length < 2) {
      notify(`Give the ${businessMode.itemSingular} a name.`, 'error')
      return
    }
    const price = Math.round(Number(itemDraft.priceNaira))
    if (!Number.isFinite(price) || price < 0) {
      notify('Enter a valid price in naira.', 'error')
      return
    }
    setBusy(true)
    try {
      await adminPost('menu.item.save', {
        id: itemDraft.id,
        categoryId: itemDraft.categoryId,
        name: itemDraft.name,
        description: itemDraft.description,
        priceNaira: price,
        station: itemDraft.station,
        fulfillment: itemDraft.fulfillment,
        prepMinutes: Math.max(0, Math.round(Number(itemDraft.prepMinutes) || 0)),
        available: itemDraft.available,
        featured: itemDraft.featured,
        trackStock: itemDraft.trackStock,
        stock: itemDraft.trackStock ? Math.max(0, Math.round(Number(itemDraft.stock) || 0)) : null,
        tags: withItemBarcode(itemDraft.tags.split(',').map((tag) => tag.trim()).filter(Boolean), itemDraft.barcode),
        options: itemDraft.options,
      })
      notify(`${itemDraft.name.trim()} saved`, 'success')
      setItemDialogOpen(false)
      setItemDraft(null)
      await refreshCatalog()
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not save the item.', 'error')
    } finally {
      setBusy(false)
    }
  }

  async function toggleAvailable(item: PosMenuItem) {
    setBusy(true)
    try {
      await adminPost('menu.item.save', {
        id: item.id,
        categoryId: item.categoryId,
        name: item.name,
        description: item.description,
        priceNaira: item.priceNaira,
        station: item.station,
        fulfillment: item.fulfillment,
        prepMinutes: item.prepMinutes,
        available: !item.available,
        featured: item.featured,
        trackStock: item.trackStock,
        stock: item.stock,
        tags: item.tags,
        options: item.options,
      })
      notify(`${item.name} ${item.available ? 'switched off' : 'switched on'}`, 'success')
      await refreshCatalog()
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not update the item.', 'error')
    } finally {
      setBusy(false)
    }
  }

  async function confirmDeleteItem() {
    if (!deleteItem) return
    setBusy(true)
    try {
      await adminPost('menu.item.delete', { id: deleteItem.id })
      notify(`${deleteItem.name} removed`, 'success')
      setDeleteItem(null)
      await refreshCatalog()
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not remove the item.', 'error')
    } finally {
      setBusy(false)
    }
  }

  function openNewCategory() {
    setCategoryDraft({ id: undefined, name: '', description: '', stationDefault: 'kitchen', active: true })
    setCategoryDialogOpen(true)
  }

  function openEditCategory(category: PosCategory) {
    setCategoryDraft({
      id: category.id,
      name: category.name,
      description: category.description,
      stationDefault: category.stationDefault,
      active: category.active,
    })
    setCategoryDialogOpen(true)
  }

  async function saveCategory() {
    if (categoryDraft.name.trim().length < 2) {
      notify('Give the category a name.', 'error')
      return
    }
    setBusy(true)
    try {
      await adminPost('menu.category.save', categoryDraft)
      notify(`Category ${categoryDraft.name.trim()} saved`, 'success')
      setCategoryDialogOpen(false)
      await refreshCatalog()
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not save the category.', 'error')
    } finally {
      setBusy(false)
    }
  }

  async function confirmDeleteCategory() {
    if (!deleteCategory) return
    setBusy(true)
    try {
      await adminPost('menu.category.delete', { id: deleteCategory.id })
      notify(`${deleteCategory.name} removed`, 'success')
      setDeleteCategory(null)
      if (categoryFilter === deleteCategory.id) setCategoryFilter('all')
      await refreshCatalog()
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not remove the category.', 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-5">
      <SectionHeading
        eyebrow={businessMode.hospitality ? 'Menu & pricing' : 'Product catalogue & inventory'}
        title={businessMode.itemLabel}
        description={businessMode.hospitality ? 'Switch plates on and off, set prices in naira, route them to kitchen or bar, and choose whether they are ready-made or cooked to order.' : 'Manage products, prices, barcodes and stock quantities. USB and Bluetooth barcode scanners can type into the barcode field at checkout.'}
        action={
          <Button onClick={openNewItem} className="self-start" disabled={categories.length === 0}>
            <Plus className="size-4" aria-hidden="true" /> New item
          </Button>
        }
      />

      <section aria-labelledby="categories-title">
        <div className="flex items-center justify-between gap-3">
          <h2 id="categories-title" className="font-display text-xl font-semibold tracking-tight">
            Categories
          </h2>
          <Button size="sm" variant="outline" onClick={openNewCategory}>
            <Plus className="size-3.5" aria-hidden="true" /> Add category
          </Button>
        </div>
        <div className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4 pb-1 no-scrollbar sm:mx-0 sm:flex-wrap sm:px-0">
          <button
            type="button"
            onClick={() => setCategoryFilter('all')}
            aria-pressed={categoryFilter === 'all'}
            className={
              categoryFilter === 'all'
                ? 'h-9 shrink-0 rounded-full border border-primary bg-primary px-4 text-xs font-semibold text-primary-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none'
                : 'h-9 shrink-0 rounded-full border border-border bg-card px-4 text-xs font-semibold text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none'
            }
          >
            All ({items.length})
          </button>
          {categories.map((category) => {
            const count = items.filter((item) => item.categoryId === category.id).length
            const active = categoryFilter === category.id
            return (
              <div
                key={category.id}
                className={
                  active
                    ? 'flex shrink-0 items-center gap-1 rounded-full border border-primary bg-primary pr-1 pl-3 text-xs font-semibold text-primary-foreground'
                    : 'flex shrink-0 items-center gap-1 rounded-full border border-border bg-card pr-1 pl-3 text-xs font-semibold text-muted-foreground'
                }
              >
                <button type="button" onClick={() => setCategoryFilter(category.id)} aria-pressed={active} className="h-9 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
                  {category.name} ({count})
                  {!category.active ? ' · off' : ''}
                </button>
                <button
                  type="button"
                  onClick={() => openEditCategory(category)}
                  aria-label={`Edit category ${category.name}`}
                  className="inline-flex size-7 items-center justify-center rounded-full transition-colors hover:bg-secondary hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  <Pencil className="size-3" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteCategory(category)}
                  aria-label={`Delete category ${category.name}`}
                  className="inline-flex size-7 items-center justify-center rounded-full transition-colors hover:bg-destructive/20 hover:text-destructive focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  <Trash2 className="size-3" aria-hidden="true" />
                </button>
              </div>
            )
          })}
        </div>
      </section>

      <div className="relative w-full sm:max-w-xs">
        <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder={`Search ${businessMode.itemLabel.toLowerCase()}, tags or barcode…`}
          aria-label={`Search ${businessMode.itemLabel.toLowerCase()} and barcodes`}
          className="focus-frame h-11 w-full rounded-full border border-border bg-card pr-4 pl-10 text-sm outline-none placeholder:text-muted-foreground/70"
        />
      </div>

      {filteredItems.length === 0 ? (
        <EmptyState
          icon={<BookOpen className="size-6" aria-hidden="true" />}
          title={`No ${businessMode.itemLabel.toLowerCase()} here`}
          description={`Add a ${businessMode.itemSingular} to this category or try another filter.`}
          action={
            categories.length > 0 ? (
              <Button onClick={openNewItem}>
                <Plus className="size-4" aria-hidden="true" /> New item
              </Button>
            ) : undefined
          }
        />
      ) : (
        <ul className="grid gap-2.5 md:grid-cols-2 xl:grid-cols-3">
          {filteredItems.map((item) => {
            const category = categories.find((entry) => entry.id === item.categoryId)
            return (
              <li key={item.id}>
                <Card className={item.available ? 'flex h-full flex-col gap-3' : 'flex h-full flex-col gap-3 opacity-65'}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[0.65rem] tracking-[0.12em] text-muted-foreground uppercase">{category?.name ?? 'Uncategorised'}</p>
                      <p className="mt-0.5 font-semibold">{item.name}</p>
                      <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-primary">{formatNaira(item.priceNaira)}</p>
                    </div>
                    {businessMode.hospitality && <Pill tone={item.station === 'bar' ? 'accent' : 'neutral'}>{STATION_LABELS[item.station]}</Pill>}
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {businessMode.hospitality && <><Pill tone={item.fulfillment === 'ready' ? 'accent' : 'muted'}>{FULFILLMENT_LABELS[item.fulfillment]}</Pill>{item.fulfillment === 'made_to_order' && <Pill tone="muted">{item.prepMinutes} min</Pill>}</>}
                    {item.trackStock && (
                      <Pill tone={(item.stock ?? 0) <= 0 ? 'danger' : (item.stock ?? 0) <= catalog.settings.operations.lowStockThreshold ? 'primary' : 'muted'}>
                        {item.stock ?? 0} in stock
                      </Pill>
                    )}
                    {item.featured && <Pill tone="primary">Featured</Pill>}
                    {!item.available && <Pill tone="danger">Off the menu</Pill>}
                  </div>

                  {item.tags.length > 0 && (
                    <p className="text-xs text-muted-foreground">{getVisibleItemTags(item.tags).map((tag) => `#${tag}`).join(' ')}</p>
                  )}

                  <div className="mt-auto flex flex-wrap gap-2 pt-1">
                    <Button size="sm" variant={item.available ? 'outline' : 'primary'} disabled={busy} onClick={() => void toggleAvailable(item)}>
                      {item.available ? 'Switch off' : 'Switch on'}
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => openEditItem(item)}>
                      <Pencil className="size-3.5" aria-hidden="true" /> Edit
                    </Button>
                    <Button size="sm" variant="danger" onClick={() => setDeleteItem(item)}>
                      <Trash2 className="size-3.5" aria-hidden="true" />
                    </Button>
                  </div>
                </Card>
              </li>
            )
          })}
        </ul>
      )}

      <Modal
        open={itemDialogOpen && itemDraft !== null}
        onClose={() => setItemDialogOpen(false)}
        title={itemDraft?.id ? `Edit ${businessMode.itemSingular}` : `New ${businessMode.itemSingular}`}
        wide
        footer={
          <>
            <Button variant="outline" onClick={() => setItemDialogOpen(false)}>
              Cancel
            </Button>
            <Button disabled={busy} onClick={() => void saveItem()}>
              {busy ? 'Saving…' : 'Save item'}
            </Button>
          </>
        }
      >
        {itemDraft && (
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Name">
                <TextInput value={itemDraft.name} onChange={(event) => setItemDraft({ ...itemDraft, name: event.target.value })} maxLength={80} placeholder={businessMode.hospitality ? 'Party Jollof Rice' : 'e.g. Bottled water'} />
              </Field>
              <Field label="Category">
                <SelectInput value={itemDraft.categoryId} onChange={(event) => setItemDraft({ ...itemDraft, categoryId: Number(event.target.value) })}>
                  {categories.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                    </option>
                  ))}
                </SelectInput>
              </Field>
            </div>
            <Field label="Description">
              <TextInput value={itemDraft.description} onChange={(event) => setItemDraft({ ...itemDraft, description: event.target.value })} maxLength={400} placeholder={businessMode.hospitality ? 'Smoky party jollof with fried plantain' : 'Product details, size or model'} />
            </Field>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Price (₦)">
                <TextInput
                  type="number"
                  min={0}
                  inputMode="numeric"
                  value={itemDraft.priceNaira}
                  onChange={(event) => setItemDraft({ ...itemDraft, priceNaira: event.target.value })}
                  className="font-mono"
                />
              </Field>
              {businessMode.hospitality && (
                <>
                  <Field label="Station">
                    <SelectInput value={itemDraft.station} onChange={(event) => setItemDraft({ ...itemDraft, station: event.target.value as Station })}>
                      <option value="kitchen">Kitchen</option>
                      <option value="bar">Bar</option>
                    </SelectInput>
                  </Field>
                  <Field label="Fulfilment">
                    <SelectInput value={itemDraft.fulfillment} onChange={(event) => setItemDraft({ ...itemDraft, fulfillment: event.target.value as Fulfillment })}>
                      <option value="made_to_order">Made to order</option>
                      <option value="ready">Ready-made</option>
                    </SelectInput>
                  </Field>
                </>
              )}
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              {businessMode.hospitality && (
              <Field label="Prep minutes">
                <TextInput
                  type="number"
                  min={0}
                  max={240}
                  value={itemDraft.prepMinutes}
                  onChange={(event) => setItemDraft({ ...itemDraft, prepMinutes: event.target.value })}
                />
              </Field>
              )}
              <Field label="Tags (comma separated)" className="sm:col-span-2">
                <TextInput value={itemDraft.tags} onChange={(event) => setItemDraft({ ...itemDraft, tags: event.target.value })} placeholder={businessMode.hospitality ? 'rice, spicy, bestseller' : 'brand, size, colour'} />
              </Field>
              {!businessMode.hospitality && (
                <Field label="Barcode / SKU" className="sm:col-span-2">
                  <TextInput value={itemDraft.barcode} onChange={(event) => setItemDraft({ ...itemDraft, barcode: event.target.value.replace(/\s+/g, '').toUpperCase().slice(0, 64) })} maxLength={64} placeholder="Scan or enter the product barcode" />
                  <p className="mt-1 text-xs text-muted-foreground">A USB or Bluetooth scanner that types like a keyboard works here. Barcode values must be unique within this branch.</p>
                </Field>
              )}
            </div>
            <div className="rounded-xl border border-border bg-background/40 px-4 py-1">
              <Toggle label={businessMode.hospitality ? 'Available on the menu' : 'Available for sale'} checked={itemDraft.available} onChange={(value) => setItemDraft({ ...itemDraft, available: value })} />
              <Toggle label="Featured" description={businessMode.hospitality ? 'Show this dish first on the guest menu.' : 'Highlight this product in catalogue listings.'} checked={itemDraft.featured} onChange={(value) => setItemDraft({ ...itemDraft, featured: value })} />
              <Toggle
                label="Track stock"
                description={businessMode.hospitality ? 'Useful for ready-made dishes finished ahead of service.' : 'Keep an on-hand quantity and block checkout when the item is out of stock. Record quantities in Inventory.'}
                checked={itemDraft.trackStock}
                onChange={(value) => setItemDraft({ ...itemDraft, trackStock: value })}
              />
              {itemDraft.trackStock && (
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border py-3">
                  <p className="max-w-sm text-xs leading-relaxed text-muted-foreground">
                    Quantities are managed in Inventory so deliveries, losses and physical counts are recorded with an audit trail.
                  </p>
                  <Button size="sm" variant="outline" onClick={() => { setItemDialogOpen(false); openView('inventory') }}>
                    Manage stock
                  </Button>
                </div>
              )}
            </div>
            {itemDraft.options.length > 0 && (
              <p className="text-xs leading-relaxed text-muted-foreground">
                This dish has {itemDraft.options.length} option group{itemDraft.options.length === 1 ? '' : 's'} (
                {itemDraft.options.map((group) => group.name).join(', ')}). They stay as configured when you save.
              </p>
            )}
          </div>
        )}
      </Modal>

      <Modal
        open={deleteItem !== null}
        onClose={() => setDeleteItem(null)}
        title={deleteItem ? `Remove ${deleteItem.name}?` : 'Remove item'}
        description="Items that were already sold are kept on past orders; this takes the dish off the menu."
        footer={
          <>
            <Button variant="outline" onClick={() => setDeleteItem(null)}>
              Keep it
            </Button>
            <Button variant="danger" disabled={busy} onClick={() => void confirmDeleteItem()}>
              Remove item
            </Button>
          </>
        }
      >
        <p className="text-sm leading-relaxed text-muted-foreground">
          If the item has never been ordered it is deleted. If it has order history it is switched off instead so old
          receipts stay accurate.
        </p>
      </Modal>

      <Modal
        open={categoryDialogOpen}
        onClose={() => setCategoryDialogOpen(false)}
        title={categoryDraft.id ? 'Edit category' : 'New category'}
        footer={
          <>
            <Button variant="outline" onClick={() => setCategoryDialogOpen(false)}>
              Cancel
            </Button>
            <Button disabled={busy} onClick={() => void saveCategory()}>
              {busy ? 'Saving…' : 'Save category'}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Field label="Name">
            <TextInput value={categoryDraft.name} onChange={(event) => setCategoryDraft({ ...categoryDraft, name: event.target.value })} maxLength={60} placeholder="From the Pot" />
          </Field>
          <Field label="Description">
            <TextInput value={categoryDraft.description} onChange={(event) => setCategoryDraft({ ...categoryDraft, description: event.target.value })} maxLength={300} />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            {businessMode.hospitality && (
              <Field label="Default station">
                <SelectInput value={categoryDraft.stationDefault} onChange={(event) => setCategoryDraft({ ...categoryDraft, stationDefault: event.target.value as Station })}>
                  <option value="kitchen">Kitchen</option>
                  <option value="bar">Bar</option>
                </SelectInput>
              </Field>
            )}
            <div className="rounded-xl border border-border bg-background/40 px-3">
              <Toggle label="Category active" checked={categoryDraft.active} onChange={(value) => setCategoryDraft({ ...categoryDraft, active: value })} />
            </div>
          </div>
        </div>
      </Modal>

      <Modal
        open={deleteCategory !== null}
        onClose={() => setDeleteCategory(null)}
        title={deleteCategory ? `Delete ${deleteCategory.name}?` : 'Delete category'}
        footer={
          <>
            <Button variant="outline" onClick={() => setDeleteCategory(null)}>
              Cancel
            </Button>
            <Button variant="danger" disabled={busy} onClick={() => void confirmDeleteCategory()}>
              Delete category
            </Button>
          </>
        }
      >
        <p className="text-sm leading-relaxed text-muted-foreground">
          Categories that still hold dishes cannot be deleted — move or remove those dishes first.
        </p>
      </Modal>
    </div>
  )
}
