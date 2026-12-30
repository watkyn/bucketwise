import { Controller } from "@hotwired/stimulus"
import { Money } from "money"

const percentSections = ["payment_source", "deposit", "transfer_from", "transfer_to"]

export default class extends Controller {
  static targets = [
    "form", "newEvent", "successNotice",
    "generalInfo", "paymentSource", "creditOptions", "deposit",
    "transferFrom", "transferTo", "reallocateFrom", "reallocateTo",
    "tags", "tagsCollapsed", "tagItems", "tagItemsCollapsed", "taggedItems",
    "memo", "memoLink", "recallEvent",
    "expenseTotal", "actorName", "percentToggle",
    "links"
  ]

  static values = {
    accounts: Object,
    tags: Array,
    returnTo: String,
    defaultActor: String,
    defaultDate: String,
    source: String
  }

  percentOn = false

  connect() {
    this.nextID = 0
    this.recalledEvents = null
    this.currentEvent = -1
    this.updateUnassigned()
  }

  revealExpense(event) {
    if (event) event.preventDefault()
    this.highlightLink("expense_link")
    this.revealBasicForm()
    this.showLabels("expense_label")
    if (this.hasPaymentSourceTarget) this.paymentSourceTarget.classList.remove("hidden")
    if (this.hasActorNameTarget) this.actorNameTarget.focus()
  }

  revealDeposit(event) {
    if (event) event.preventDefault()
    this.highlightLink("deposit_link")
    this.revealBasicForm()
    this.showLabels("deposit_label")
    if (this.hasDepositTarget) this.depositTarget.classList.remove("hidden")
    if (this.hasActorNameTarget) this.actorNameTarget.focus()
  }

  revealTransfer(event) {
    if (event) event.preventDefault()
    this.highlightLink("transfer_link")
    this.revealBasicForm()
    this.showLabels("transfer_label")
    if (this.hasTransferFromTarget) this.transferFromTarget.classList.remove("hidden")
    if (this.hasTransferToTarget) this.transferToTarget.classList.remove("hidden")
    if (this.hasActorNameTarget) this.actorNameTarget.focus()
  }

  visibleSplitSections() {
    return percentSections.filter(section => this.available(section))
  }

  lineItemRows(section) {
    return Array.from(document.getElementById(`${section}.line_items`)?.querySelectorAll("li") || [])
  }

  togglePercentMode(event) {
    if (event) event.preventDefault()
    const sections = this.visibleSplitSections()
    if (sections.length === 0) return
    const toPercent = !this.percentOn
    if (toPercent && Money.parse("expense_total") === 0) return

    sections.forEach(section => {
      this.lineItemRows(section).forEach(row => {
        const input = row.querySelector("input[type=text]")
        if (input && input.value.trim() !== "") {
          const cents = this.rowCents(section, input)
          input.value = toPercent ? this.percentForCents(cents) : Money.formatValue(cents)
        }
      })
    })
    this.percentOn = toPercent
    this.updateUnassigned()
    this.syncPercentToggle()
  }

  applyRowMode(section, row) {
    const percent = this.percentOn
    const unit = row.querySelector(".line-item-unit")
    if (unit) unit.textContent = percent ? "%" : "$"
    const computed = row.querySelector(".line-item-computed")
    if (computed) {
      computed.classList.toggle("hidden", !percent)
      if (percent) {
        const input = row.querySelector("input[type=text]")
        if (input) computed.textContent = `≈ $${Money.dollars(this.rowCents(section, input))}`
      }
    }
  }

  syncPercentToggle() {
    if (!this.hasPercentToggleTarget) return
    const on = this.percentOn
    const el = this.percentToggleTarget
    el.style.backgroundColor = on ? "black" : "white"
    el.style.color = on ? "white" : "#9ca3af"
    el.style.borderColor = on ? "black" : "#e5e7eb"
    el.style.fontWeight = on ? "700" : "400"
    el.title = on ? "Use dollar amounts" : "Use percentages"
    el.setAttribute("aria-pressed", String(on))
  }

  percentForCents(cents) {
    const total = Money.parse("expense_total")
    const percent = cents / total * 100

    // Keep enough precision to round-trip the original cents.
    for (let precision = 2; precision <= 12; precision++) {
      const rounded = Number(percent.toFixed(precision))
      if (Math.round(total * rounded / 100) === cents) return String(rounded)
    }
    return String(percent)
  }

  rowCents(section, field) {
    if (this.percentOn) {
      const total = Money.parse("expense_total")
      const percent = Number(field.value.trim())
      return Number.isFinite(percent) ? Math.round(total * Math.abs(percent) / 100) : 0
    }
    return Money.parse(field)
  }

  revealReallocation(direction, accountId, bucketId) {
    this.revealBasicForm()
    if (this.hasGeneralInfoTarget) this.generalInfoTarget.classList.add("hidden")

    const section = `reallocate_${direction}`
    const sectionEl = document.getElementById(section)
    if (!sectionEl) return

    const accountField = document.getElementById(`account_for_${section}`)
    if (accountField) accountField.value = accountId

    const lineItems = document.getElementById(`${section}.line_items`)
    if (lineItems) lineItems.innerHTML = ""
    sectionEl.classList.remove("hidden")

    this.updateBucketsFor(section)
    const primarySelect = sectionEl.querySelector("p.primary select")
    if (primarySelect) this.selectBucket(primarySelect, bucketId)
    this.addLineItemTo(section, true)
  }

  revealBasicForm() {
    if (this.hasNewEventTarget) this.newEventTarget.classList.remove("hidden")
    if (this.hasSuccessNoticeTarget) this.successNoticeTarget.classList.add("hidden")
    this.hideAllLabels()
    if (this.hasGeneralInfoTarget) this.generalInfoTarget.classList.remove("hidden")
    this.hideAllSections()
  }

  hideAllSections() {
    const sections = [
      this.hasPaymentSourceTarget && this.paymentSourceTarget,
      this.hasCreditOptionsTarget && this.creditOptionsTarget,
      this.hasDepositTarget && this.depositTarget,
      this.hasTransferFromTarget && this.transferFromTarget,
      this.hasTransferToTarget && this.transferToTarget,
      this.hasReallocateFromTarget && this.reallocateFromTarget,
      this.hasReallocateToTarget && this.reallocateToTarget
    ]
    sections.forEach(s => { if (s) s.classList.add("hidden") })
  }

  showLabels(className) {
    this.element.querySelectorAll(`.${className}`).forEach(el => el.classList.remove("hidden"))
  }

  hideAllLabels() {
    this.element.querySelectorAll(".expense_label, .deposit_label, .transfer_label").forEach(el => el.classList.add("hidden"))
  }

  highlightLink(id) {
    if (this.hasLinksTarget) {
      this.linksTarget.querySelectorAll("a").forEach(link => {
        if (link.id === id) {
          link.classList.add("bg-bucketwise-green", "text-bucketwise-green-dark", "border", "border-bucketwise-green-dark")
        } else {
          link.classList.remove("bg-bucketwise-green", "text-bucketwise-green-dark", "border", "border-bucketwise-green-dark")
        }
      })
    }
  }

  cancel(event) {
    if (event) event.preventDefault()
    if (this.returnToValue) {
      window.location.href = this.returnToValue
    } else {
      this.highlightLink("")
      this.reset()
      if (this.hasNewEventTarget) this.newEventTarget.classList.add("hidden")
    }
  }

  reset() {
    if (this.hasFormTarget) this.formTarget.reset()
    for (const section of [...percentSections, "credit_options", "reallocate_from", "reallocate_to"]) {
      this.resetSection(section)
    }
    this.hideAllSections()
    if (this.hasMemoTarget) this.memoTarget.classList.add("hidden")
    if (this.hasMemoLinkTarget) this.memoLinkTarget.classList.remove("hidden")
    if (this.hasTagItemsTarget) this.tagItemsTarget.classList.add("hidden")
    if (this.hasTagItemsCollapsedTarget) this.tagItemsCollapsedTarget.classList.remove("hidden")
    if (this.hasTaggedItemsTarget) this.taggedItemsTarget.innerHTML = ""
    if (this.hasTagsTarget) this.tagsTarget.classList.add("hidden")
    if (this.hasTagsCollapsedTarget) this.tagsCollapsedTarget.classList.remove("hidden")
    if (this.hasRecallEventTarget) this.recallEventTarget.classList.add("hidden")
    this.updateUnassigned()
  }

  resetSection(section) {
    const lineItems = document.getElementById(`${section}.line_items`)
    if (lineItems) lineItems.innerHTML = ""

    for (const control of ["account", "single_bucket"]) {
      document.getElementById(`${section}.${control}`)?.classList.remove("hidden")
    }
    for (const control of ["multiple_buckets", "check_options", "repayment_options"]) {
      document.getElementById(`${section}.${control}`)?.classList.add("hidden")
    }
  }

  revealMemo(event) {
    if (event) event.preventDefault()
    if (!this.hasMemoTarget || !this.hasMemoLinkTarget) return
    this.memoLinkTarget.classList.add("hidden")
    this.memoTarget.classList.remove("hidden")
    this.memoTarget.querySelector("textarea").focus()
  }

  revealTags(event) {
    if (event) event.preventDefault()
    if (!this.hasTagsTarget || !this.hasTagsCollapsedTarget) return
    this.tagsCollapsedTarget.classList.add("hidden")
    this.tagsTarget.classList.remove("hidden")
    this.tagsTarget.querySelector("input").focus()
  }

  revealPartialTags(event) {
    if (event) event.preventDefault()
    if (!this.hasTagItemsTarget || !this.hasTagItemsCollapsedTarget) return
    this.addTaggedItem()
    this.addTaggedItem()
    this.tagItemsCollapsedTarget.classList.add("hidden")
    this.tagItemsTarget.classList.remove("hidden")
    this.tagItemsTarget.querySelector("input").focus()
  }

  handleAccountChange(event) {
    const select = event.currentTarget
    const section = select.dataset.section
    const sectionEl = document.getElementById(section)
    if (!sectionEl) return

    const multipleBuckets = document.getElementById(`${section}.multiple_buckets`)
    const lineItems = document.getElementById(`${section}.line_items`)
    const singleBucket = document.getElementById(`${section}.single_bucket`)

    if (multipleBuckets) multipleBuckets.classList.add("hidden")
    if (lineItems) lineItems.innerHTML = ""
    if (singleBucket) singleBucket.classList.remove("hidden")
    const accountRow = document.getElementById(`${section}.account`)
    if (accountRow) accountRow.classList.remove("hidden")

    this.updateBucketsFor(section, true)
    const checkOptions = document.getElementById(`${section}.check_options`)
    const repaymentOptions = document.getElementById(`${section}.repayment_options`)
    const creditOptions = document.getElementById("credit_options")

    if (checkOptions) checkOptions.classList.add("hidden")
    if (repaymentOptions) repaymentOptions.classList.add("hidden")
    if (creditOptions && section === "payment_source") creditOptions.classList.add("hidden")

    if (select.value !== "") {
      const acctId = parseInt(select.value)
      const account = this.accountsValue[acctId]
      if (!account) return

      if (account.role === "credit-card" && section === "payment_source" && repaymentOptions) {
        repaymentOptions.classList.remove("hidden")
      }
      if (account.role === "checking" && checkOptions) {
        checkOptions.classList.remove("hidden")
      }
    }
  }

  handleBucketChange(event) {
    const select = event.currentTarget
    const section = select.dataset.section
    const selected = select.value

    if (selected === "+") {
      this.addLineItemTo(section, true)
      this.addLineItemTo(section, true)
      const multipleBuckets = document.getElementById(`${section}.multiple_buckets`)
      const singleBucket = document.getElementById(`${section}.single_bucket`)
      if (multipleBuckets) multipleBuckets.classList.remove("hidden")
      if (singleBucket) singleBucket.classList.add("hidden")
      if (section === "credit_options") {
        document.getElementById("credit_options.account")?.classList.add("hidden")
      }
      this.updateBucketsFor(section)
    } else if (selected === "++") {
      const acctId = document.getElementById(`account_for_${section}`)?.value
      const name = prompt("Name your new bucket:")
      const accounts = this.accountsValue
      const account = acctId ? accounts[acctId] : null
      if (name && account) {
        const value = "n:" + name
        account.buckets.push({ id: value, name: name })
        account.buckets.sort((a, b) => a.name.localeCompare(b.name))
        this.accountsValue = accounts
        this.updateBucketsFor(section)
        this.selectBucket(select, value)
      } else {
        select.selectedIndex = 0
      }
    }
  }

  showRepaymentOptions(event) {
    if (event) event.preventDefault()
    const section = event.currentTarget.dataset.section
    const repaymentOptions = document.getElementById(`${section}.repayment_options`)
    const creditOptions = document.getElementById("credit_options")
    if (repaymentOptions) repaymentOptions.classList.add("hidden")
    if (creditOptions) creditOptions.classList.remove("hidden")
  }

  updateBucketsFor(section, reset) {
    const skipAside = section === "credit_options"
    const acctField = document.getElementById(`account_for_${section}`)
    if (!acctField) return

    const disabled = acctField.tagName === "SELECT" && acctField.value === ""
    const acctId = disabled ? null : acctField.value

    if (section === "credit_options") {
      const singleBucket = document.getElementById("credit_options.single_bucket")
      const singleSelect = singleBucket?.querySelector("select")
      if (singleSelect) {
        this.populateBucket(singleSelect, acctId, { reset, disabled, skipAside })
      }
      const lineItems = document.getElementById("credit_options.line_items")
      lineItems?.querySelectorAll("li").forEach(row => {
        const rowAcct = row.querySelector("select.account_for_credit_options_row")?.value
        const bucketSelect = row.querySelector("select.bucket_for_credit_options")
        if (bucketSelect) {
          this.populateBucket(bucketSelect, rowAcct || null, { reset, disabled: !rowAcct, skipAside })
        }
      })
      return
    }

    const bucketSelects = this.element.querySelectorAll(`#${section} select.bucket_for_${section}`)
    bucketSelects.forEach(select => {
      this.populateBucket(select, acctId, { reset, disabled, skipAside })
    })
  }

  handleRowAccountChange(event) {
    const select = event.currentTarget
    const row = select.closest("li")
    const bucketSelect = row?.querySelector("select.bucket_for_credit_options")
    if (bucketSelect) {
      this.populateBucket(bucketSelect, select.value || null, { reset: true, disabled: !select.value, skipAside: true })
    }
  }

  populateBucket(select, acctId, options = {}) {
    let selected
    if (select.selectedIndex >= 0) {
      selected = select.options[select.selectedIndex]?.value
    }

    while (select.options.length > 0) select.options[0] = null

    if (options.disabled) {
      select.disabled = true
      select.options[0] = new Option("-- Select an account --", "")
    } else {
      select.disabled = false
      let i = 0
      let defaultBucket
      const buckets = this.accountsValue[acctId]?.buckets || []
      buckets.forEach(bucket => {
        if (bucket.role !== "aside" || !options.skipAside) {
          select.options[i++] = new Option(bucket.name, bucket.id)
          if (bucket.role === "default") defaultBucket = bucket
        }
      })

      if (select.classList.contains("splittable")) {
        select.options[i++] = new Option("-- More than one --", "+")
      }
      select.options[i++] = new Option("-- Add a new bucket --", "++")

      const bucketId = options.reset ? defaultBucket?.id : selected
      if (bucketId) this.selectBucket(select, bucketId)
    }
  }

  selectBucket(select, value) {
    for (let i = 0; i < select.options.length; i++) {
      if (select.options[i].value == value) {
        select.selectedIndex = i
        break
      }
    }
  }

  addLineItem(event) {
    event.preventDefault()
    const section = event.currentTarget.dataset.section
    this.addLineItemTo(section, true)
  }

  addLineItemTo(section, populate) {
    const ol = document.getElementById(`${section}.line_items`)
    if (!ol) return

    const template = document.getElementById(`template.${section}`)
    if (!template) return

    const li = document.createElement("li")
    li.innerHTML = template.innerHTML
    ol.appendChild(li)

    if (populate) {
      if (section === "credit_options") {
        const rowAcctSelect = li.querySelector("select.account_for_credit_options_row")
        const sectionAcct = document.getElementById("account_for_credit_options")?.value
        let rowAcct = null
        if (populate !== true && populate.account_id) {
          rowAcct = String(populate.account_id)
        } else if (sectionAcct) {
          rowAcct = sectionAcct
        }
        if (rowAcctSelect && rowAcct) rowAcctSelect.value = rowAcct
        const bucketSelect = li.querySelector("select.bucket_for_credit_options")
        if (bucketSelect && rowAcct) {
          this.populateBucket(bucketSelect, rowAcct, { skipAside: true })
          if (populate !== true) {
            this.selectBucket(bucketSelect, populate.bucket_id)
          }
        }
      } else {
        const acctSelect = document.getElementById(`account_for_${section}`)
        const acctId = acctSelect?.value
        const bucketSelect = li.querySelector("select")
        if (bucketSelect && acctId) {
          this.populateBucket(bucketSelect, acctId, { skipAside: section === "credit_options" })
          if (populate !== true) {
            this.selectBucket(bucketSelect, populate.bucket_id)
          }
        }
      }
    }

    const input = li.querySelector("input")
    if (input && populate !== true) {
      const cents = Math.abs(populate.amount)
      const total = Money.parse("expense_total")
      input.value = (this.percentOn && total !== 0) ? this.percentForCents(cents) : Money.formatValue(cents)
    }
    if (input) input.focus()
    this.updateUnassigned()
  }

  removeLineItem(event) {
    event.preventDefault()
    const li = event.currentTarget.closest("li")
    if (li) li.remove()
    this.updateUnassigned()
  }

  addTaggedItem() {
    const ol = this.taggedItemsTarget
    const template = document.getElementById("template.tags")
    if (!ol || !template) return

    const li = document.createElement("li")
    const id = `tagged_item_i${this.nextID++}`
    li.innerHTML = template.innerHTML.replace(/\{ID\}/g, id)
    ol.appendChild(li)

    const input = li.querySelector("input")
    if (input) input.focus()
  }

  removeTaggedItem(event) {
    event.preventDefault()
    const li = event.currentTarget.closest("li")
    if (li) li.remove()
  }

  updateUnassigned() {
    if (this.hasSuccessNoticeTarget) this.successNoticeTarget.classList.add("hidden")
    for (const section of ["payment_source", "credit_options", "deposit", "transfer_from", "transfer_to"]) {
      this.updateUnassignedFor(section)
    }
  }

  remainderFor(section) {
    return Money.parse("expense_total") - this.computeTotalForLineItems(section)
  }

  absorbRemainder(event) {
    event.preventDefault()
    const row = event.currentTarget.closest("li")
    const list = row ? row.closest("ol") : null
    if (!list) return

    const section = list.id.split(".")[0]
    const unassigned = this.remainderFor(section)
    if (unassigned === 0) return

    const input = row.querySelector("input[type=text]")
    if (!input) return
    if (this.percentOn && Money.parse("expense_total") === 0) return

    const newAmount = this.rowCents(section, input) + unassigned
    if (newAmount <= 0) return
    input.value = this.percentOn ? this.percentForCents(newAmount) : Money.formatValue(newAmount)
    this.updateUnassigned()
  }

  updateUnassignedFor(section) {
    const sectionEl = document.getElementById(section)
    if (!sectionEl) return

    const total = Money.parse("expense_total")
    const unassigned = this.remainderFor(section)
    const rows = this.lineItemRows(section)
    rows.forEach(row => this.applyRowMode(section, row))
    const unassignedEl = document.getElementById(`${section}.unassigned`)
    if (!unassignedEl) return

    if (unassigned > 0) {
      unassignedEl.innerHTML = `<strong>$${Money.dollars(unassigned)}</strong> of $${Money.dollars(total)} remains unallocated.`
    } else if (unassigned < 0) {
      unassignedEl.innerHTML = `You've overallocated <strong>$${Money.dollars(unassigned)}</strong>.`
    } else {
      unassignedEl.innerHTML = ""
    }

    this.updateAbsorbButtons(section, rows, unassigned)
  }

  updateAbsorbButtons(section, rows, unassigned) {
    const balanced = rows.length > 1 && unassigned !== 0
    let tip = "Absorb the remaining difference into this bucket"
    if (unassigned > 0) {
      tip = `Absorb $${Money.dollars(unassigned)} into this bucket`
    } else if (unassigned < 0) {
      tip = `Remove $${Money.dollars(unassigned)} overage from this bucket`
    }
    rows.forEach(row => {
      const button = row.querySelector(".absorb-remainder")
      if (button) {
        const input = row.querySelector("input[type=text]")
        const rowAmount = input ? this.rowCents(section, input) : 0
        const show = balanced && rowAmount + unassigned > 0
        button.classList.toggle("hidden", !show)
        button.setAttribute("data-tip", tip)
        button.setAttribute("aria-label", tip)
      }
    })
  }

  updateAmount() {
    this.updateUnassigned()
  }

  checkActorName() {
    if (!this.hasRecallEventTarget) return
    if (this.actorNameTarget.value.trim()) {
      this.recallEventTarget.classList.remove("hidden")
    } else {
      this.recallEventTarget.classList.add("hidden")
    }
    this.recalledEvents = null
  }

  recall(event) {
    event.preventDefault()
    if (!this.recalledEvents) {
      return this.loadRecalledEvents(event.currentTarget.dataset.url)
    }

    this.recallNext()
  }

  recallNext() {
    if (this.recalledEvents.length === 0) {
      alert("No transactions matched the criteria you specified.")
      return
    }

    this.currentEvent = (this.currentEvent + 1) % this.recalledEvents.length
    const recalled = this.recalledEvents[this.currentEvent]
    const evt = recalled.event || recalled
    this.rehydrate(evt)
  }

  loadRecalledEvents(url) {
    const params = `page=0&size=10&actor=${encodeURIComponent(this.actorNameTarget.value)}`
    return fetch(`${url}?${params}`, {
      headers: { "Accept": "application/json" }
    })
      .then(r => r.json())
      .then(data => {
        this.recalledEvents = data
        this.currentEvent = -1
        this.recallNext()
      })
      .catch(err => alert(err.message || "Unable to recall transactions"))
  }

  rehydrate(event) {
    const savedDate = document.getElementById("event_occurred_on")?.value
    const savedActor = document.getElementById("event_actor_name")?.value

    this.reset()

    if (savedDate) document.getElementById("event_occurred_on").value = savedDate
    if (savedActor) document.getElementById("event_actor_name").value = savedActor
    if (this.hasExpenseTotalTarget) this.expenseTotalTarget.value = Money.formatValue(event.value)

    const memoField = document.getElementById("event_memo")
    if (memoField) {
      memoField.value = event.memo || ""
      if (memoField.value && this.hasMemoTarget) this.revealMemo()
    }

    if (this.hasRecallEventTarget) this.recallEventTarget.classList.remove("hidden")

    switch (event.role) {
      case "expense":
        this.revealExpense()
        this.rehydrateSection("payment_source", event)
        this.rehydrateSection("credit_options", event)
        break
      case "deposit":
        this.revealDeposit()
        this.rehydrateSection("deposit", event)
        break
      case "transfer":
        this.revealTransfer()
        this.rehydrateSection("transfer_from", event)
        this.rehydrateSection("transfer_to", event)
        break
      default:
        alert(`Can't rehydrate '${event.role}' events`)
        return
    }

    this.rehydrateTagsForEvent(event)
  }

  rehydrateSection(section, event) {
    const items = event.line_items.filter(item => item.role === section)
    if (items.length === 0) return

    const sectionEl = document.getElementById(section)
    if (sectionEl) sectionEl.classList.remove("hidden")

    const account = this.accountsValue[items[0].account_id]
    const acctSelect = document.getElementById(`account_for_${section}`)
    if (acctSelect && account) {
      acctSelect.value = account.id
      if (account.role === "checking") {
        const checkOptions = document.getElementById(`${section}.check_options`)
        if (checkOptions) checkOptions.classList.remove("hidden")
        const checkNumber = document.getElementById("event_check_number")
        if (checkNumber) checkNumber.value = event.check_number || ""
      }
      if (section === "payment_source" && account.role === "credit-card" && !event.line_items.some(item => item.role === "credit_options")) {
        document.getElementById(`${section}.repayment_options`)?.classList.remove("hidden")
      }
    }

    this.updateBucketsFor(section)

    if (items.length === 1) {
      const singleBucket = document.getElementById(`${section}.single_bucket`)
      const select = singleBucket?.querySelector("select")
      if (select) this.selectBucket(select, items[0].bucket_id)
    } else {
      const multipleBuckets = document.getElementById(`${section}.multiple_buckets`)
      const singleBucket = document.getElementById(`${section}.single_bucket`)
      if (multipleBuckets) multipleBuckets.classList.remove("hidden")
      if (singleBucket) singleBucket.classList.add("hidden")
      if (section === "credit_options") {
        document.getElementById("credit_options.account")?.classList.add("hidden")
      }

      items.forEach(item => {
        this.addLineItemTo(section, item)
      })
    }
  }

  rehydrateTagsForEvent(event) {
    const wholeTags = []
    const partialTags = []

    event.tagged_items.forEach(item => {
      if (item.amount < event.value) {
        partialTags.push(item)
      } else {
        wholeTags.push(item)
      }
    })

    if (wholeTags.length > 0 || partialTags.length > 0) {
      this.revealTags()
      if (wholeTags.length > 0) {
        const tags = wholeTags.map(item => item.name).join(", ")
        const input = this.tagsTarget.querySelector("input")
        if (input) input.value = tags
      }
      if (partialTags.length > 0) {
        this.tagItemsCollapsedTarget.classList.add("hidden")
        this.tagItemsTarget.classList.remove("hidden")
        partialTags.forEach(item => this.addTaggedItem())
      }
    }
  }

  submit(event) {
    event.preventDefault()
    if (!this.hasFormTarget) return

    try {
      const data = this.serialize()
      const action = this.formTarget.action
      const wasExpense = this.available("payment_source")

      fetch(action, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-CSRF-Token": document.querySelector("meta[name='csrf-token']")?.content,
          "Accept": "text/vnd.turbo-stream.html"
        },
        body: JSON.stringify(data)
      }).then(async response => {
        if (response.redirected) {
          window.location.href = response.url
          return null
        }
        if (response.ok) {
          return response.text()
        }
        throw new Error(await this.errorMessage(response))
      }).then(html => {
        if (html === null) return
        Turbo.renderStreamMessage(html)
        this.refreshAutocompleteItems(data.event)
        this.reset()
        if (wasExpense) this.revealExpense()
        if (this.hasNewEventTarget) this.newEventTarget.classList.remove("hidden")
        if (this.hasSuccessNoticeTarget) this.successNoticeTarget.classList.remove("hidden")
      }).catch(err => {
        alert(err.message || "An error occurred")
      })
    } catch (e) {
      alert(e.message || "An error occurred")
    }
  }

  refreshAutocompleteItems(event) {
    const tagNames = (event.tagged_items || []).map(item => String(item.tag_id).replace(/^n:/, ""))
    this.tagsValue = this.withSuggestions(this.tagsValue, tagNames)

    this.element.querySelectorAll('[data-controller~="autocomplete"]').forEach(completer => {
      const input = completer.querySelector('[data-autocomplete-target="input"]')
      if (input?.name === "event[actor_name]") {
        this.promotePayeeSuggestion(completer, event.actor_name?.trim())
      } else {
        completer.dataset.autocompleteItemsValue = JSON.stringify(this.tagsValue)
      }
    })
  }

  promotePayeeSuggestion(completer, name) {
    if (name) {
      const suggestions = JSON.parse(completer.dataset.autocompleteItemsValue)
      const normalizedName = name.toUpperCase()
      const index = suggestions.findIndex(item => item.toUpperCase() === normalizedName)
      const payee = index >= 0 ? suggestions.splice(index, 1)[0] : name
      completer.dataset.autocompleteItemsValue = JSON.stringify([payee, ...suggestions])
    }
  }

  withSuggestions(items, newItems) {
    const suggestions = [...items]

    newItems.forEach(item => {
      if (item && !suggestions.some(existing => existing.toLowerCase() === item.toLowerCase())) {
        suggestions.push(item)
      }
    })

    return suggestions.sort((left, right) => left.localeCompare(right))
  }

  async errorMessage(response) {
    try {
      const errors = await response.clone().json()
      if (errors && typeof errors === "object") {
        const messages = Object.entries(errors)
          .map(([field, msgs]) => `${this.humanizeErrorField(field)} ${Array.isArray(msgs) ? msgs.join(", ") : msgs}`)
        if (messages.length > 0) return messages.join("\n")
      }
    } catch {
    }
    return `Request failed (${response.status})`
  }

  humanizeErrorField(field) {
    const labels = {
      actor_name: this.actorNameErrorLabel(),
      occurred_on: "Date",
      line_items: "Transaction details",
      tagged_items: "Tags",
      check_number: "Check number",
      memo: "Description"
    }
    if (labels[field]) return labels[field]

    const name = field.replace(/_/g, " ")
    return name.charAt(0).toUpperCase() + name.slice(1)
  }

  actorNameErrorLabel() {
    if (this.element?.querySelector(".expense_label:not(.hidden)")) return "Payee"
    if (this.element?.querySelector(".deposit_label:not(.hidden)")) return "Deposit source"
    if (this.element?.querySelector(".transfer_label:not(.hidden)")) return "Transfer description"
    return "Transaction description"
  }

  available(section) {
    const el = document.getElementById(section)
    return el && !el.classList.contains("hidden")
  }

  serialize() {
    const data = { event: { line_items: [], tagged_items: [] } }

    if (this.available("general_information")) {
      this.serializeGeneralInformation(data)
    } else {
      data.event.occurred_on = this.defaultDateValue
      data.event.actor_name = this.defaultActorValue
    }

    this.serializeMemo(data)

    const sections = {
      payment_source: { expense: true },
      credit_options: { expense: true },
      deposit: { expense: false },
      transfer_from: { expense: true },
      transfer_to: { expense: false },
      reallocate_from: { expense: false, reallocation: true },
      reallocate_to: { expense: true, reallocation: true }
    }

    for (const [section, options] of Object.entries(sections)) {
      if (this.available(section)) {
        this.serializeSection(data, section, options)
      }
    }

    this.serializeTags(data)
    return data
  }

  serializeGeneralInformation(data) {
    const generalInfo = document.getElementById("general_information")
    if (!generalInfo) return

    generalInfo.querySelectorAll("input, select, textarea").forEach(field => {
      if (field.name && field.name !== "amount" && field.name.trim() !== "") {
        this.addToRequest(data, field.name, field.value)
      }
    })
  }

  serializeMemo(data) {
    const memoField = document.getElementById("event_memo")
    if (memoField) data.event.memo = memoField.value
  }

  serializeSection(data, section, options = {}) {
    const accountId = document.getElementById(`account_for_${section}`)?.value
    let expense = 0

    const totalEl = document.getElementById("expense_total")
    if (totalEl) {
      const total = Money.parse("expense_total")
      expense = (options.expense ? -1 : 1) * total
    }

    const checkOptions = document.getElementById(`${section}.check_options`)
    if (this.sectionWantsCheckOptions(section) && checkOptions && !checkOptions.classList.contains("hidden")) {
      data.event.check_number = checkOptions.querySelector("input")?.value
    }

    const singleBucket = document.getElementById(`${section}.single_bucket`)
    if (section === "credit_options" && (!singleBucket || singleBucket.classList.contains("hidden"))) {
      this.serializeCreditOptions(data, accountId)
      return
    }
    if (singleBucket && !singleBucket.classList.contains("hidden")) {
      const bucketId = singleBucket.querySelector("select")?.value
      this.addLineItemRecord(data, accountId, bucketId, expense, section)
    } else {
      expense = this.addLineItems(data, accountId, section, options)
    }

    if (options.reallocation) {
      const sectionEl = document.getElementById(section)
      const primarySelect = sectionEl?.querySelector("p.primary select")
      const bucketId = primarySelect?.value
      this.addLineItemRecord(data, accountId, bucketId, -expense, "primary")
    }

    if (section === "credit_options") {
      const total = Money.parse("expense_total")
      this.addLineItemRecord(data, accountId, "r:aside", total, "aside")
    }
  }

  serializeCreditOptions(data, sectionAccountId) {
    const totals = {}
    const lineItems = document.getElementById("credit_options.line_items")
    if (!lineItems) return

    lineItems.querySelectorAll("li").forEach(row => {
      const field = row.querySelector("input[type=text]")
      if (field && field.value.trim() !== "") {
        const rowAccountId = row.querySelector("select.account_for_credit_options_row")?.value || sectionAccountId
        const bucketId = row.querySelector("select.bucket_for_credit_options")?.value
        const amount = -Money.parse(field)
        totals[rowAccountId] = (totals[rowAccountId] || 0) + amount
        this.addLineItemRecord(data, rowAccountId, bucketId, amount, "credit_options")
      }
    })

    Object.entries(totals).forEach(([accountId, total]) => {
      this.addLineItemRecord(data, accountId, "r:aside", Math.abs(total), "aside")
    })
  }

  addLineItems(data, accountId, section, options = {}) {
    let value = 0
    const lineItems = document.getElementById(`${section}.line_items`)
    if (!lineItems) return value

    lineItems.querySelectorAll("li").forEach(row => {
      const bucketId = row.querySelector("select")?.value
      const field = row.querySelector("input[type=text]")
      if (field && field.value.trim() !== "") {
        const amount = (options.expense ? -1 : 1) * this.rowCents(section, field)
        value += amount
        this.addLineItemRecord(data, accountId, bucketId, amount, section)
      }
    })

    return value
  }

  addLineItemRecord(data, accountId, bucketId, amount, role) {
    data.event.line_items.push({ account_id: accountId, bucket_id: bucketId, amount, role })
  }

  serializeTags(data) {
    const tags = document.getElementById("tags")
    if (tags && !tags.classList.contains("hidden")) {
      this.serializeEventTags(data)
      const tagItems = document.getElementById("tag_items")
      if (tagItems && !tagItems.classList.contains("hidden")) {
        this.serializeItemTags(data)
      }
    }
  }

  serializeEventTags(data) {
    const tagList = document.getElementById("event_tags_list")?.value?.trim()
    if (!tagList) return

    const total = this.computeTotal()
    tagList.split(",").forEach(name => {
      const trimmed = name.trim()
      if (trimmed) {
        data.event.tagged_items.push({ amount: total, tag_id: "n:" + trimmed })
      }
    })
  }

  serializeItemTags(data) {
    const taggedItems = this.taggedItemsTarget
    if (!taggedItems) return

    taggedItems.querySelectorAll("li").forEach(row => {
      const name = row.querySelector("input.tag")?.value?.trim()
      if (name) {
        const amount = Money.parse(row.querySelector("input.number"))
        data.event.tagged_items.push({ amount, tag_id: "n:" + name })
      }
    })
  }

  computeTotal() {
    const reallocateTo = document.getElementById("reallocate_to")
    const reallocateFrom = document.getElementById("reallocate_from")

    if (reallocateTo && !reallocateTo.classList.contains("hidden")) {
      return this.computeTotalForLineItems("reallocate_to")
    } else if (reallocateFrom && !reallocateFrom.classList.contains("hidden")) {
      return this.computeTotalForLineItems("reallocate_from")
    } else {
      return Money.parse("expense_total")
    }
  }

  computeTotalForLineItems(section) {
    let total = 0
    const lineItems = document.getElementById(`${section}.line_items`)
    if (lineItems) {
      lineItems.querySelectorAll("input[type=text]").forEach(field => {
        total += this.rowCents(section, field)
      })
    }
    return total
  }

  addToRequest(obj, name, value) {
    const parts = name.replace("][", ",").replace("[", ",").replace("]", "").split(",")
    let current = obj
    for (let i = 0; i < parts.length - 1; i++) {
      if (!current[parts[i]]) current[parts[i]] = {}
      current = current[parts[i]]
    }
    current[parts[parts.length - 1]] = value
  }

  sectionWantsCheckOptions(section) {
    return ["payment_source", "transfer_from", "deposit"].includes(section)
  }
}
