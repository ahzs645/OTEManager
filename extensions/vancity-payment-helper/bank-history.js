// Reads only a transfer detail already opened by the user in Vancity's Sent
// view. No buttons, bank requests, security fields, or account balances.
export function readSentTransfer() {
  try {
    const sentPath = "/banking/etransfers-space/etransfers";
    if (
      location.origin !== "https://my.vancity.com" ||
      ![sentPath, `${sentPath}/etransfers-home`].includes(
        location.pathname.replace(/\/$/, ""),
      )
    )
      throw new Error(
        "Open Vancity → e-Transfers → Sent, then open the transfer details.",
      );
    const visible = (el) =>
      !!el?.getClientRects().length &&
      getComputedStyle(el).visibility !== "hidden" &&
      !el.closest('[hidden],[aria-hidden="true"]');
    const clean = (s) => s.replace(/\s+/g, " ").trim();
    const dialogs = [...document.querySelectorAll('[role="dialog"]')].filter(
      visible,
    );
    if (
      dialogs.length !== 1 ||
      !/Transfer details/.test(dialogs[0].textContent)
    )
      throw new Error(
        "Open one transfer's details in Vancity's Sent list first.",
      );
    const fields = new Map();
    for (const row of dialogs[0].querySelectorAll(
      ".scheduled-bill-details-content-item",
    )) {
      if (!visible(row)) continue;
      const label = clean(row.querySelector(".item-title")?.textContent || "");
      if (fields.has(label))
        throw new Error(
          "The transfer details contain repeated labels. Check Vancity.",
        );
      const parts = [...row.querySelectorAll(".item-value")].map((el) =>
        clean(el.textContent),
      );
      fields.set(label, parts.join(" "));
    }
    const amount = (fields.get("Amount") || "")
      .replace(/^Minus\s*/, "")
      .match(/^-\s*\$\s*(\d{1,3}(?:,\d{3})*|\d+)\.(\d{2})$/);
    const account = (fields.get("Sent from") || "").match(/\b(\d{8,20})\b/);
    const email = (fields.get("Notified by") || "").toLowerCase();
    const date = fields.get("Transaction date") || "";
    const status = fields.get("Status") || "";
    const message = fields.get("Message") || "";
    if (
      !amount ||
      !account ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      !/^\d{1,2} [A-Za-z]{3} \d{4} \d{2}:\d{2}$/.test(date) ||
      ![
        "Pending",
        "Completed",
        "Deposited",
        "Accepted",
        "Cancelled",
        "Canceled",
        "Expired",
        "Declined",
        "Returned",
      ].includes(status) ||
      !message ||
      message.length > 400 ||
      !fields.get("Sent to")
    )
      throw new Error(
        "The open Sent transfer is incomplete or unsupported. Use the original send receipt.",
      );
    const amountCents =
      Number(amount[1].replaceAll(",", "")) * 100 + Number(amount[2]);
    if (!Number.isSafeInteger(amountCents) || amountCents <= 0)
      throw new Error("Invalid transfer amount.");
    return {
      status: "history-detail",
      detail: {
        recipientEmail: email,
        recipientName: fields.get("Sent to"),
        amountCents,
        message,
        transactionDate: date,
        bankStatus: status,
        sourceAccountLastFour: account[1].slice(-4),
      },
    };
  } catch (error) {
    return { status: "error", message: error.message };
  }
}

export function recoverSentReceipt(detail, reference, fee) {
  if (
    !["Pending", "Completed", "Deposited", "Accepted"].includes(
      detail.bankStatus,
    )
  )
    throw new Error(
      "Only an active or completed Sent transfer can be recorded as paid.",
    );
  const date = /^(\d{1,2}) ([A-Za-z]{3}) (\d{4}) (\d{2}):(\d{2})$/.exec(
    detail.transactionDate,
  );
  const months = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ];
  const month = date ? months.indexOf(date[2]) + 1 : 0;
  if (
    !month ||
    !/^\d{20}$/.test(reference) ||
    !reference.startsWith(
      `${date[3]}${String(month).padStart(2, "0")}${date[1].padStart(2, "0")}${date[4]}${date[5]}`,
    )
  )
    throw new Error(
      "Enter the 20-digit reference from the original Vancity receipt for this transfer date and time.",
    );
  const amount = /^(\d{1,7})\.(\d{2})$/.exec(fee);
  if (!amount)
    throw new Error(
      "Enter the service fee shown on the receipt, such as 0.00.",
    );
  const transferDate = `${date[1]} ${date[2]} ${date[3]}`;
  return {
    bank: "Vancity",
    status: "sent",
    currency: "CAD",
    reference,
    recipientEmail: detail.recipientEmail,
    recipientName: detail.recipientName,
    amountCents: detail.amountCents,
    feeCents: Number(amount[1]) * 100 + Number(amount[2]),
    message: detail.message,
    transferDate,
    receiptDate: `${transferDate} - ${date[4]}:${date[5]}`,
    sourceAccountLastFour: detail.sourceAccountLastFour,
  };
}

export function matchSentTransfer(detail, receipts) {
  const clean = (s) => s.replace(/\s+/g, " ").trim();
  const matches = Object.entries(receipts).filter(([, entry]) => {
    const receipt = entry.data?.receipt;
    return (
      receipt &&
      detail.recipientEmail === receipt.recipientEmail &&
      detail.amountCents === receipt.amountCents &&
      clean(detail.message) === clean(receipt.message) &&
      detail.sourceAccountLastFour === receipt.sourceAccountLastFour &&
      detail.transactionDate === clean(receipt.receiptDate.replace(" - ", " "))
    );
  });
  if (matches.length !== 1)
    throw new Error(
      matches.length
        ? "More than one saved receipt matches these details. Review the original references."
        : "No saved send receipt matches the email, amount, message, date and source account. History alone does not supply the original bank receipt reference.",
    );
  return { reference: matches[0][0], entry: matches[0][1] };
}
