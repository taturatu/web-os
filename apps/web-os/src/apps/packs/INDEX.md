# packs 共有インデックス（自動生成）

Web OS の packs ファイル一覧。実物を読む前にこのインデックスとハッシュで差分確認し、
ハッシュが前回と変わったファイルだけ実物を開くこと。再生成: このファイルと同じ手順のスクリプトで sha256 を取り直す。

| ファイル | サイズ(B) | sha256(先頭12) | 主な export | メモ |
|---|---|---|---|---|
| calc.tsx | 123195 | 7be5bb7b0dff | SciCalcApp, BaseConvApp, RomanApp, FractionApp | eslint-disable-next-line react-hooks/exhaustive-deps |
| consol-calc.tsx | 5549 | 14c394bf296b | CraftcalcApp, MathtoolsApp, ConvboxApp |  |
| consol-fun.tsx | 3534 | 4ed1fe081bc6 | FortuneboxApp, FunboxApp |  |
| consol-game.tsx | 8324 | bfcab6943e76 | GameboxApp |  |
| consol-health.tsx | 3780 | 140a1de715a0 | HealthboxApp |  |
| consol-learn.tsx | 3881 | da826cb17464 | LearnboxApp |  |
| consol-life.tsx | 6926 | 7f9e09435bd9 | LifeboxApp, MoneyboxApp |  |
| consol-tools.tsx | 8017 | a7173cfc4c21 | DevboxApp, TextboxApp, TimeboxApp, MusicboxApp |  |
| daily1.tsx | 169566 | f822aecb1b15 | SokobanApp, ShoppingListApp, IntervalTimerApp, CipherApp | Move log: one arrow per step taken (walks and pushes alike), |
| daily10.tsx | 212046 | 3363ec5f848d | MindmapApp, DecisionApp, CleanrotaApp | 表のヘッダーなど狭い場所向けの小さなコピーボタン（CopyBtn と同じくクリップボードへ実際に書き込み、成功時は ✓ |
| daily11.tsx | 44614 | 8cc1189814a8 | SwotApp, TimelineApp, TimeblockApp | 検索語に一致する部分をハイライトして返す（絞り込み中だけ見た目が変わる） |
| daily12.tsx | 30372 | 427adcc7515e | DebtrepayApp, CaffeineApp, RehearsalApp |  |
| daily13.tsx | 37847 | 3df9048e2c5d | QuitsmokeApp, RenameFilesApp, MoonphaseApp |  |
| daily14.tsx | 41033 | f59a7d006f3e | TidechartApp, AlcohollogApp, SuncalcApp | eslint-disable-next-line react-hooks/exhaustive-deps |
| daily15.tsx | 31902 | 6b23413270f3 | CarbonfootApp, UtilitybillApp, MeetingcostApp |  |
| daily16.tsx | 32150 | 34c2b1201985 | KnitcounterApp, GardenplanApp, TimelapseApp |  |
| daily17.tsx | 30971 | 2f051927f70a | PoilogApp, FurusatoApp, GachalogApp | [給与収入（万円）, 寄付上限の目安（円）] 総務省の簡易目安表のおおよその値 |
| daily18.tsx | 33851 | 8cd3f91b9d83 | GiftcardApp, BorrowlogApp, InsurancelogApp |  |
| daily19.tsx | 33166 | 7441879b34e4 | ShoecareApp, NengajoApp, OutfitlogApp |  |
| daily2.tsx | 184537 | c0dc51a99ee9 | FridgeApp, TournamentApp, WorkLogApp | 再入庫時は元の期限が分からないため「期限なし」で入れる（今日を期限にすると入れた直後から期限警告が出てしまう） |
| daily20.tsx | 28310 | c19efa5474e5 | LibraryloanApp, ParceltrackApp, DrawdownApp |  |
| daily21.tsx | 18572 | 0fec23476132 | HydrationApp, TypingtestApp, SavingsgoalApp | 2026-12-17 日次追加の3本（ハブ内セクション） |
| daily22.tsx | 16991 | fc560c783b14 | DaycounterApp, SleepcalcApp, DecisionwheelApp | 2026-12-19 日次追加の3本 |
| daily3.tsx | 193765 | 5e2ebc73f732 | PlantCareApp, SubscApp, SeatingApp | 水やり履歴の削除（表示中の一括消去・全消し）も誤操作に備えて取り消せるようにする（従来は履歴の削除だけが取り消し不可だっ |
| daily4.tsx | 226348 | c6e5126b0c8f | DeparturesApp, EnvelopesApp, RecipeboxApp | 残り分数を「2時間5分」「45分」のように読む（60分未満は分のみ、ちょうどの時間は時間のみ） |
| daily5.tsx | 214643 | a23cc60ddfb4 | MedlogApp, PackingApp, UnitpriceApp, BiorhythmApp | 薬ごとの直近7日（今日を含む）の服用チェック数。履歴全体の集計とは別に、薬単位で続いているかを見る目安 |
| daily6.tsx | 226684 | 851a5e4a6c2b | SplitsmartApp, WarrantylogApp, ScreentimeApp | 追加フォームの下書き保存（入力途中でアプリを閉じても、払った人・何に・金額・負担する人が端末に残り、次に開いた時に続きか |
| daily7.tsx | 153827 | 5c38cb0e54a7 | StockpileApp, BabylogApp, StudylogApp | 月曜=0 |
| daily8.tsx | 182226 | aed844ceede2 | ScorekeeperApp, VocabApp, PacklistApp | ラウンド入力中の下書きは端末に保存する（アプリを閉じたり再読み込みしても入力途中の点数が消えない。記録・取り消し時は既存 |
| daily9.tsx | 260387 | 7e11434abc80 | SpeedreadApp, KanbanApp, MealplanApp | 最後に読み終えたときの実績（語数・所要時間・実効WPM）を保存し、次回の目安として表示する |
| dev.tsx | 103309 | 42c2695b3d64 | HashApp, UuidApp, PwCheckApp, HtmlPreviewApp | Identify a pasted hash value from its length / character set |
| files2.tsx | 85708 | 63516f87c973 | VFilesApp, TrashApp, ZipToolApp | B09追加 |
| fun.tsx | 80200 | 543d23f297f7 | OmikujiApp, BingoApp, TeamSplitApp, ScoreboardApp | eslint-disable-next-line react-hooks/exhaustive-deps |
| games1.tsx | 78299 | a2be81eb6b5e | SimonApp, LightsOutApp, MastermindApp, HangmanApp | eslint-disable-next-line react-hooks/exhaustive-deps |
| games2.tsx | 98227 | 24017ed0de84 | GomokuApp, Connect4App, FlappyApp, PongApp | eslint-disable-next-line react-hooks/exhaustive-deps |
| games3.tsx | 87269 | 7a49963b2f26 | SlidePuzzleApp, FloodApp, PegSolitaireApp, ColorMatchApp | eslint-disable-next-line react-hooks/exhaustive-deps |
| games4.tsx | 91671 | 399fd5bfe7cd | GridMemoryApp, TicTacToeApp, DotsBoxesApp, WarApp | tttMinimax は × 視点のスコア。○ の手番では次の手は ×（max）から評価し符号を反転する。 |
| health.tsx | 82499 | 348d8e4773ce | localKey, TdeeApp, BodyFatApp, PaceApp | 年齢帯ごとの基礎代謝基準値（kcal/kg/日）の目安： [18-29, 30-49, 50-64, 65-74, 75 |
| hubShell.tsx | 4148 | f10d54a00eb8 | HubShell, PairTabs |  |
| image.tsx | 77228 | f4e44d89f81e | ImgFilterApp, ImgResizeApp, ImgConvertApp, PixelArtApp | 変換後サイズのリアルタイム推定 |
| learn.tsx | 81513 | fa4a8961f407 | FlashcardsApp, MathDrillApp, KanjiQuizApp, EnglishQuizApp | 学習セッション（1回の学習モード）の集計。終了時に結果を表示し、 |
| life.tsx | 92211 | 73c67bc9ff50 | HabitApp, BookLogApp, DueDateApp, PetAgeApp | 月曜始まり |
| media2.tsx | 134510 | c826ba6e8180 | ImgViewApp, VideoPlayerApp, AudioPlayerApp, PdfViewApp | Snapshot first: clearing the input empties the live FileList |
| money.tsx | 116181 | c6c2ca33354d | ExpenseApp, LoanApp, CompoundApp, TaxCalcApp | ボーナス払い（6か月ごと）と毎月の繰上を元金へ追加 |
| music.tsx | 73215 | 9bc8cf9630c2 | MetronomeApp, playTone, PianoApp, DrumPadApp | スケジューラ：BPM/細分化が変わったら間隔を張り直す |
| newcalc.tsx | 148299 | ce6012d8a53c | MatrixApp, VectorApp, StatisticsApp, ProbabilityApp | eslint-disable-next-line react-hooks/exhaustive-deps |
| newfun.tsx | 166580 | d9d7e77b9461 | FortuneApp, TarotApp, KujiApp, AmidaApp | eslint-disable-next-line react-hooks/exhaustive-deps |
| newgame1.tsx | 237817 | 59ea41255962 | TetrisApp, RunnerApp, MazeApp, SugorokuApp | eslint-disable-next-line react-hooks/exhaustive-deps |
| newgame2.tsx | 177614 | 99edb879ae2f | WordsearchApp, CrosswordminiApp, AnagramApp, NumberguessApp | eslint-disable-next-line react-hooks/exhaustive-deps |
| newhealth.tsx | 138590 | 92d02208da24 | StretchApp, WorkoutlogApp, PlankApp, RunlogApp |  |
| newlearn.tsx | 109089 | e603f94841e3 | Quiz, YojijukugoApp, KokugoApp, KotowazaApp | eslint-disable-next-line react-hooks/exhaustive-deps |
| newlife.tsx | 164634 | 3faf448d4087 | MenuApp, ShoppingcalcApp, CouponApp, PointcardsApp |  |
| newmedia.tsx | 160577 | b8b5f7b98005 | BeatmakerApp, ChordplayApp, WhitegenApp, SoundboardApp | eslint-disable-next-line react-hooks/exhaustive-deps |
| newtool.tsx | 143613 | 601d5240b76e | AngleconvApp, PressureconvApp, EnergyconvApp, DensityApp | eslint-disable-next-line react-hooks/exhaustive-deps |
| osapps.tsx | 98885 | ad157c48ef4e | UsersApp, WallpapersApp, VaultApp | 新規作成 |
| prod.tsx | 48353 | e62a8a01ccf5 | ContactsApp, SpreadsheetApp | 次の誕生日までの日数（誕生日未登録は最後尾に回すため Infinity） |
| realapps.tsx | 10125 | e7c0842d9f14 | GitHubApp, WikipediaApp, BlueskyApp |  |
| shared.tsx | 13164 | 9e8456fd5655 | useLocal, loadAllGameStats, seedGameStats, useGameStats |  |
| system2.tsx | 175567 | 5fc6b94b14a9 | SysMonitorApp, StorageInfoApp, DeviceInfoApp, BatteryApp | FPS: rAF で実測（1秒ごとのフレーム数）。一時停止中はサンプルを積まない |
| system3.tsx | 170107 | 8f1cd4d3aa6d | ClipboardApp, NotificationsApp, RecentAppsApp, QuickSettingsApp | .test(text.trim())) return "url"; |
| text.tsx | 159325 | 14376324f3f6 | SwapCopyBar, DiffApp, WordFreqApp, RegexApp | 二巡目B01（2026-12-09）: 空行を無視する場合は、元の行番号を保持したまま空行を取り除いてから比較する |
| time.tsx | 74106 | 6d4978e58fb9 | localKey, jpHolidaySet, isBizDay, WorldClockApp | UTC からのオフセット（分）：そのゾーンの壁時計と UTC の差 |
| wave10a.tsx | 30532 | 5548d9c93512 | Docs3App, QuizlabApp, MajorityApp, TopicwatchApp | Donut geometry: cumulative stroke offsets on a circle. |
| wave10b.tsx | 35356 | c16e78155f2f | YarnCalcApp, FabricCalcApp, GaugeCalcApp, ResinCalcApp | cm³ ≒ ml ≒ g（比重1で概算） |
| wave10g.tsx | 29061 | a3e3c7dd83d8 | SensewatchApp, SamegridApp, SonarplayApp, ZonereadApp | 0 = ランダム |
| wave10sys.tsx | 20027 | 7bd910425b57 | HubCalcApp, HubGameApp, HubLifeApp, HubTextApp | eslint-disable-next-line react-hooks/exhaustive-deps |
| daily23.tsx | 16725 | 526eeeb86fff | PostageApp, KaraokelistApp, MahjongscoreApp | 2026-12-21 日次追加の3本 |
