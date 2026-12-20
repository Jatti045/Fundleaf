import {useEffect, useRef, useState} from "react";
import { getCurrencySymbol } from "@/constants/Currencies";
import { getExchangeRate } from "@/utils/currencyConverter";
import { TransactionType } from "@/types/transaction/types";
import { useTransactionOperations } from "./useTransactionOperation";

export function useTransactionDraft(openSheet: boolean, editingTransaction: any, onClose?: () => void) {
  const operations = useTransactionOperations();
  const [dirty, setDirty] = useState(false);
  const [showPicker, setShowPicker] = useState(false);
  const [showCurrencyPicker, setShowCurrencyPicker] = useState(false);
  const [conversionPreview, setConversionPreview] = useState<string | null>(
    null,
  );
  const [isCalculatingConversion, setIsCalculatingConversion] = useState(false);
  const [convertedPreview, setConvertedPreview] = useState<{
    key: string;
    amount: number;
  } | null>(null);

  const {
    setTxName,
    txAmount,
    setTxAmount,
    setTxDate,
    setTxSelectedCategoryAndId,
    txCurrency,
    setTxCurrency,
    userCurrency,
    setType,
    monthStartDate,
    monthEndDate,
    clearCreateSubmission,
  } = operations;

  const conversionKey = `${txCurrency}:${userCurrency}:${txAmount}`;
  const convertedAmountForPreview = txCurrency === userCurrency
    ? Number(txAmount)
    : convertedPreview?.key === conversionKey ? convertedPreview.amount : 0;

  const earliest = monthStartDate.getTime();
  const latest = monthEndDate.getTime();
  const previous = useRef<string | null>(null);
  useEffect(() => {
    const key = !openSheet ? null : editingTransaction ? "edit:" + editingTransaction.id : "create";
    const prior = previous.current;
    previous.current = key;
    if (key === prior) {
      if (key === "create") {
        setTxDate(date => date.getTime() < earliest || date.getTime() > latest
          ? new Date(Math.min(latest, Math.max(earliest, date.getTime()))) : date);
      }
      return;
    }
    if (prior !== null) clearCreateSubmission();
    setDirty(false);
    setShowPicker(false);
    setShowCurrencyPicker(false);
    const row = openSheet ? editingTransaction : undefined;
    const amount = row?.originalAmount ?? row?.amount;
    setTxName(row?.name || "");
    setTxAmount(amount == null ? "" : String(Math.abs(amount)));
    setTxSelectedCategoryAndId({
      id: row?.budgetId ?? row?.budget?.id ?? "",
      name: row?.category || "",
    });
    setTxCurrency(row?.originalCurrency || row?.baseCurrency || userCurrency);
    setType(row?.type === TransactionType.INCOME ? TransactionType.INCOME : TransactionType.EXPENSE);
    setTxDate(current => {
      if (!openSheet) return new Date();
      if (row?.date) return new Date(row.date);
      if (prior === null && current.getTime() >= earliest && current.getTime() <= latest) return current;
      return new Date(Math.min(latest, Math.max(earliest, Date.now())));
    });
    if (!openSheet) onClose?.();
  }, [openSheet, editingTransaction, earliest, latest, clearCreateSubmission, onClose,
    setTxName, setTxAmount, setTxSelectedCategoryAndId, setTxDate, setTxCurrency, setType, userCurrency]);

  // Show a live conversion preview when amount or currency changes
  useEffect(() => {
    if (txCurrency === userCurrency || !txAmount || Number(txAmount) <= 0) {
      setIsCalculatingConversion(false);
      setConversionPreview(null);
      return;
    }
    let cancelled = false;
    setIsCalculatingConversion(true);
    (async () => {
      try {
        const rate = await getExchangeRate(txCurrency, userCurrency);
        if (!cancelled) {
          const converted = (Number(txAmount) * rate).toFixed(2);
          setConvertedPreview({ key: conversionKey, amount: Number(converted) });
          setConversionPreview(
            `≈ ${getCurrencySymbol(userCurrency)}${converted} ${userCurrency} (rate: ${rate.toFixed(4)})`,
          );
          setIsCalculatingConversion(false);
        }
      } catch {
        if (!cancelled) {
          setConvertedPreview(null);
          setConversionPreview("Unable to fetch rate");
          setIsCalculatingConversion(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [txAmount, txCurrency, userCurrency, conversionKey]);

  return { ...operations, dirty, setDirty, showPicker, setShowPicker, showCurrencyPicker, setShowCurrencyPicker, conversionPreview, isCalculatingConversion, convertedAmountForPreview };
}
