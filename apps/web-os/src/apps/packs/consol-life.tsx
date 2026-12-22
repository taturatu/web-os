/**
 * Consolidated hub apps (2026-12-16 catalogue slimming): the small
 * single-purpose apps that used to be separate catalogue entries
 * live here as sections of a hub app. The member components are
 * imported unchanged from their original packs, so every feature
 * and every saved-data key behaves exactly as before.
 */
import { CleanrotaApp, DecisionApp } from "./daily10";
import { SwotApp, TimelineApp } from "./daily11";
import { DebtrepayApp } from "./daily12";
import { SuncalcApp, TidechartApp } from "./daily14";
import { CarbonfootApp, MeetingcostApp, UtilitybillApp } from "./daily15";
import { GardenplanApp } from "./daily16";
import { GachalogApp } from "./daily17";
import { BorrowlogApp, GiftcardApp, InsurancelogApp } from "./daily18";
import { NengajoApp, OutfitlogApp, ShoecareApp } from "./daily19";
import { DrawdownApp, LibraryloanApp, ParceltrackApp } from "./daily20";
import { SavingsgoalApp } from "./daily21";
import { PlantCareApp } from "./daily3";
import { EnvelopesApp } from "./daily4";
import { UnitpriceApp } from "./daily5";
import { SplitsmartApp, WarrantylogApp } from "./daily6";
import { StockpileApp } from "./daily7";
import { DueDateApp, FuelApp } from "./life";
import { ElectricityApp, TipCalcApp } from "./newcalc";
import { CarlogApp, CleaningApp, CouponApp, GiftlogApp, GrocerypriceApp, LaundrylogApp, MemorydayApp, MenuApp, MovingApp, PackingApp, PetlogApp, PointcardsApp, RoutinememoApp, ShoppingcalcApp, TravelogApp, WatchlogApp } from "./newlife";
import { HubShell, PairTabs } from "./hubShell";

function MoneyboxPairUnitpriceApp() {
  return <PairTabs tabs={[{ label: "単価くらべ", body: <UnitpriceApp /> }, { label: "単価比較", body: <GrocerypriceApp /> }]} />;
}

export function LifeboxApp() {
  return (
    <HubShell storageKey="webos.hub.lifebox.v1" title="くらしノート" sub="献立・持ち物・各種の記録メモなど、くらしの小物をまとめたノート" icon="house"
      sections={[
      { id: "duedate", title: "出産予定日計算", icon: "baby", body: <DueDateApp /> },
      { id: "fuel", title: "燃費計算", icon: "fuel", body: <FuelApp /> },
      { id: "menu", title: "献立プランナー", icon: "chef-hat", body: <MenuApp /> },
      { id: "shoppingcalc", title: "買い物計算機", icon: "shopping-cart", body: <ShoppingcalcApp /> },
      { id: "coupon", title: "クーポン管理", icon: "ticket", body: <CouponApp /> },
      { id: "pointcards", title: "ポイントカード管理", icon: "wallet", body: <PointcardsApp /> },
      { id: "petlog", title: "ペット記録", icon: "paw-print", body: <PetlogApp /> },
      { id: "watchlog", title: "視聴記録", icon: "clapperboard", body: <WatchlogApp /> },
      { id: "giftlog", title: "贈り物記録", icon: "gift", body: <GiftlogApp /> },
      { id: "travelog", title: "旅行記録", icon: "map", body: <TravelogApp /> },
      { id: "packing", title: "持ち物リスト", icon: "package", body: <PackingApp /> },
      { id: "moving", title: "引っ越しチェック", icon: "boxes", body: <MovingApp /> },
      { id: "carlog", title: "車両記録", icon: "gauge", body: <CarlogApp /> },
      { id: "memoryday", title: "記念日カウント", icon: "calendar-days", body: <MemorydayApp /> },
      { id: "cleaning", title: "掃除ローテーション", icon: "sparkles", body: <CleaningApp /> },
      { id: "laundrylog", title: "洗濯メモ", icon: "layers", body: <LaundrylogApp /> },
      { id: "routinememo", title: "家庭の連絡メモ", icon: "sticky-note", body: <RoutinememoApp /> },
      { id: "plantcare", title: "植物ケア", icon: "leaf", body: <PlantCareApp /> },
      { id: "warrantylog", title: "保証書管理", icon: "shield-check", body: <WarrantylogApp /> },
      { id: "stockpile", title: "備蓄管理", icon: "package", body: <StockpileApp /> },
      { id: "decision", title: "意思決定マトリクス", icon: "scale", body: <DecisionApp /> },
      { id: "cleanrota", title: "家事ローテーション", icon: "repeat", body: <CleanrotaApp /> },
      { id: "swot", title: "SWOT分析ボード", icon: "grid-2x2", body: <SwotApp /> },
      { id: "timeline", title: "年表メーカー", icon: "history", body: <TimelineApp /> },
      { id: "tidechart", title: "潮汐カレンダー", icon: "waves", body: <TidechartApp /> },
      { id: "suncalc", title: "日の出・日の入り計算", icon: "sunrise", body: <SuncalcApp /> },
      { id: "carbonfoot", title: "CO2排出量計算", icon: "leaf", body: <CarbonfootApp /> },
      { id: "meetingcost", title: "会議コスト計算", icon: "users", body: <MeetingcostApp /> },
      { id: "gardenplan", title: "家庭菜園プランナー", icon: "sprout", body: <GardenplanApp /> },
      { id: "shoecare", title: "靴のお手入れ記録", icon: "footprints", body: <ShoecareApp /> },
      { id: "nengajo", title: "年賀状・手紙管理", icon: "letter-text", body: <NengajoApp /> },
      { id: "outfitlog", title: "コーデ記録", icon: "swatch-book", body: <OutfitlogApp /> },
      { id: "libraryloan", title: "図書館貸出メモ", icon: "book-open", body: <LibraryloanApp /> },
      { id: "parceltrack", title: "手紙・荷物の追跡メモ", icon: "package", body: <ParceltrackApp /> },
      { id: "electricity", title: "電気代計算", icon: "zap", body: <ElectricityApp /> },
      { id: "giftcardlog", title: "ギフトカード残高管理", icon: "ticket", body: <GiftcardApp /> },
      { id: "borrowlog", title: "貸し借りメモ", icon: "arrow-right-left", body: <BorrowlogApp /> },
      { id: "insurancelog", title: "保険ポリシー管理", icon: "shield", body: <InsurancelogApp /> },
      ]} />
  );
}

export function MoneyboxApp() {
  return (
    <HubShell storageKey="webos.hub.moneybox.v1" title="お金ツールボックス" sub="単価くらべ・割り勘精算・借入返済など、お金の計算と記録の小物集" icon="banknote"
      sections={[
      { id: "envelopes", title: "封筒予算", icon: "wallet", body: <EnvelopesApp /> },
      { id: "splitsmart", title: "割り勘精算", icon: "hand-coins", body: <SplitsmartApp /> },
      { id: "debtrepay", title: "借入返済プランナー", icon: "circle-dollar-sign", body: <DebtrepayApp /> },
      { id: "utilitybill", title: "光熱費記録", icon: "receipt", body: <UtilitybillApp /> },
      { id: "gachalog", title: "ガチャ記録", icon: "dices", body: <GachalogApp /> },
      { id: "drawdown", title: "積立投資の取り崩し計算", icon: "chart-bar", body: <DrawdownApp /> },
      { id: "savingsgoal", title: "目標貯金トラッカー", icon: "piggy-bank", body: <SavingsgoalApp /> },
      { id: "tipcalc", title: "チップ計算", icon: "receipt", body: <TipCalcApp /> },
      { id: "unitprice", title: "単価くらべ", icon: "scale", body: <MoneyboxPairUnitpriceApp /> },
      ]} />
  );
}
