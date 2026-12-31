import type { MessageId } from "./messages.ts"

export const ru: Record<MessageId, string> = {
	"locale.label": "Язык",

	"viewer.dropToOpen": "Отпустите, чтобы открыть отчёт",
	"viewer.noDemo": "На этом сайте нет демо-отчёта.",

	"editor.draftNotSaved": "Черновик не сохранился: {reason}",
	"editor.fileNotSaved": "Файл {name} не сохранился в черновике: {reason}",
	"editor.exportFailed": "Не удалось экспортировать отчёт: {reason}",
	"editor.notStored":
		"Эта запись больше не хранится. Откройте редактор заново через значок boom.",

	"menu.more": "Ещё",
	"app.theReport": "отчёте boom",
	"app.momentLinkText": "{time} в {file}: {url}",
	"app.momentLinkCopied": "Ссылка на этот момент скопирована",
	"app.editor": "Редактор",
	"app.editorHint":
		"Выберите нужный фрагмент, добавьте комментарии и экспортируйте отчёт одним файлом",
	"app.compareInput": "Отчёт для сравнения",
	"app.moreActions": "Другие действия с отчётом",
	"app.compare": "Сравнить с другим отчётом…",
	"app.compareAnother": "Сравнить с ещё одним отчётом…",
	"app.compareHint":
		"Откройте второй файл отчёта и посмотрите, чем они отличаются",
	"app.keysHint": "Нажмите ? в любой момент",
	"app.copyDraft": "Скопировать описание бага",
	"app.draftCopied": "Описание бага скопировано",
	"app.copyDraftHint": "Описание бага для трекера — только факты из отчёта",
	"app.export": "Экспортировать отчёт",
	"app.exportPart": "Экспортировать {from} – {to}",
	"app.keepContext": "+ запросы и логи вокруг",
	"app.keepContextHint":
		"Сохранить в файле запросы, консоль и шаги вне отрезка, без реплея: причина бага часто случается раньше отрезка.",
	"app.exporting": "Экспорт…",
	"app.exportHint":
		"Сохранить выбранный фрагмент с комментариями в один файл отчёта",
	"app.compareFailed": "Не удалось открыть второй отчёт: {reason}",
	"app.copyMomentLink": "Скопировать ссылку на этот момент",
	"app.copyMomentLinkHint":
		"Получатель попадёт на этот момент, когда откроет тот же файл отчёта",
	"app.screenshot": "Скриншот",
	"app.screenshotHint": "Реальный скриншот браузера QA в этот момент",
	"app.showInspector": "Показать панель вкладок",
	"app.expandPlayer": "Развернуть плеер",
	"app.withKey": "{action} ({key})",
	"app.errorCount":
		"{count, plural, one {# ошибка} few {# ошибки} other {# ошибок}}",
	"app.close": "Закрыть",
	"app.tabCount":
		"{count, plural, one {# вкладка} few {# вкладки} other {# вкладок}}",
	"app.notExported": "Ещё не экспортирован",
	"app.mode.instantReplay": "Instant Replay",
	"app.mode.recording": "Запись",
	"app.mockedFrom": "ответы API из {file}",
	"app.saved": "сохранён {date}",

	"tab.info": "Сводка",
	"tab.comments": "Комментарии",
	"tab.console": "Консоль",
	"tab.network": "Сеть",
	"tab.actions": "Шаги",
	"tab.state": "Состояние",
	"tab.environment": "Окружение",
	"tab.diff": "Сравнение",

	"plugins.title": "Плагины",
	"plugins.menuHint":
		"Добавить файл плагина, который учит boom вашему продукту",
	"plugins.intro":
		"Плагины приходят файлом JavaScript, один или несколько в файле. Плагин записывает состояние вашего продукта на странице и описывает стенд в отчёте. Он читает всё, что есть в отчёте: ставьте только файл, которому доверяете.",
	"plugins.none": "Плагины не установлены.",
	"plugins.add": "Добавить файл плагина",
	"plugins.remove": "Удалить",
	"plugins.close": "Закрыть",
	"plugins.failed": "{file} не установлен: {error}",
	"plugins.notStarted": "Плагины не запустились ({name}): {error}",
	"plugins.link": "Ссылка на файл плагина",
	"plugins.addLink": "Добавить по ссылке",
	"plugins.update": "Проверить обновления",
	"plugins.notUpdated": "Не обновлён: {error}",
	"plugins.part.record": "записывает страницу",
	"plugins.part.environment": "описывает стенд",
	"plugins.part.tab": "своя вкладка",
	"plugins.inReport":
		"В этом отчёте пришли плагины: {name}. Это код того, кто сделал файл, и он читает весь отчёт.",
	"plugins.run": "Запустить сейчас",
	"plugins.install": "Установить",
	"plugins.dismiss": "Не запускать",

	"keys.title": "Горячие клавиши",
	"keys.panel": "Вкладка «{tab}»",
	"keys.expand": "Развернуть плеер или вернуть панель вкладок",
	"keys.search": "Поиск",
	"keys.help": "Эта справка",

	"marker.comment": "комментарий",

	"app.unnamedReport": "отчёт boom",

	"comments.emptyEditor":
		"Комментариев пока нет. Напишите комментарий выше или нажмите кнопку комментария в строке на вкладке «Консоль», «Сеть» или «Шаги».",
	"comments.empty": "В этом отчёте нет комментариев.",
	"comments.anEvent": "событие",
	"comments.showDrawing": "Показать рисунок поверх записи",
	"comments.drawingChip":
		"Рисунок · {count, plural, one {# фигура} few {# фигуры} other {# фигур}}",
	"comments.onReport": "Ко всему отчёту",
	"comments.onMoment": "К моменту записи",
	"comments.seekHere": "Перейти к этому моменту",
	"comments.delete": "Удалить комментарий",
	"comments.atTime": "на {time}",
	"comments.unlink": "Отвязать от события",
	"comments.unlinkHint": "Отвязать от события и комментировать момент",
	"comments.commentOn": "Комментарий к",
	"comments.atMoment": "К моменту {time}",
	"comments.wholeReport": "Ко всему отчёту",
	"comments.comment": "Комментарий",
	"comments.placeholder": "Что здесь не так и что вы ожидали увидеть?",
	"comments.removeFile": "Убрать {name}",
	"comments.drawHint":
		"Чтобы рисовать, ведите мышью по записи. Рисунок не скрывает данные: текст страницы под ним остаётся в отчёте.",
	"comments.attachHint":
		"Или перетащите либо вставьте сюда файлы любого типа и размера",
	"comments.attach": "Прикрепить файлы",
	"comments.voiceHint":
		"Записать голосовое сообщение — оно прикрепится к комментарию файлом",
	"comments.voice": "Записать голос",
	"comments.voiceStop": "Остановить запись",
	"comments.drawTools": "Рисование поверх записи",
	"comments.toolHint": "{tool}: ведите мышью по записи",
	"comments.clearHint": "Убрать фигуры этого комментария",
	"comments.clear":
		"Убрать {count, plural, one {# фигуру} few {# фигуры} other {# фигур}}",
	"comments.drawHintButton":
		"Нарисовать стрелки, рамки, выделение и текст поверх записи в этот момент",
	"comments.draw": "Рисовать",
	"comments.add": "Добавить комментарий",
	"comments.tool.arrow": "Стрелка",
	"comments.tool.box": "Рамка",
	"comments.tool.highlight": "Выделение",
	"comments.tool.text": "Текст",
	"comments.noMicrophone": "Нет доступа к микрофону: {reason}",

	"attachment.download": "Скачать {name}",
	"attachment.missing": "Содержимого этого файла нет в отчёте",
	"drawing.notePrompt": "Текст заметки",
	"drawing.label": "Рисунок поверх записи",

	"player.inspectTitle": "boom: HTML на {time} · {url}",
	"player.inspect": "Открыть HTML",
	"player.inspectHint":
		"Открывает страницу этого момента в новой вкладке для DevTools; canvas есть только на видео",
	"player.performance": "Графики производительности",
	"player.performanceHint":
		"Загрузка основного потока, JS heap и число DOM-узлов под шкалой времени",
	"player.noReplay": "В этом отчёте нет записи DOM.",
	"player.browserTabs": "Вкладки браузера",
	"player.closedTab": "{url} (закрыта)",
	"player.address": "Адрес страницы в этот момент",
	"player.tabOpensAt": "Эта вкладка открывается на {time}",
	"player.tabNoReplay": "У этой вкладки нет записи DOM.",
	"player.markerLabel": "{kind} на {time}: {label}",
	"player.position": "Позиция воспроизведения",
	"player.play": "Воспроизвести",
	"player.pause": "Пауза",
	"player.back": "Назад на {seconds} с",
	"player.forward": "Вперёд на {seconds} с",
	"player.previousProblem": "Предыдущая проблема",
	"player.previousProblemHint": "Предыдущая ошибка или сигнал",
	"player.nextProblem": "Следующая проблема",
	"player.nextProblemHint": "Следующая ошибка или сигнал",
	"player.problemCountHint": "Сколько ошибок и сигналов на шкале уже позади",
	"player.problemCount":
		"{passed}/{count} {count, plural, one {проблема} few {проблемы} other {проблем}}",
	"player.showKeys": "Показывать нажатые клавиши",
	"player.hideKeys": "Скрыть нажатые клавиши",
	"player.speed": "Скорость воспроизведения",
	"player.moreOptions": "Другие настройки плеера",
	"player.trim": "Фрагмент для экспорта",
	"player.startHere": "Начать отсюда",
	"player.startHereHint":
		"Экспортированный отчёт начнётся с текущей позиции плеера",
	"player.endHere": "Закончить здесь",
	"player.endHereHint":
		"Экспортированный отчёт закончится на текущей позиции плеера",
	"player.keepAll": "Оставить всё",
	"player.trimPartNote": "В экспорт попадёт только этот фрагмент",
	"player.trimAllNote": "В экспорт попадёт вся запись",
	"player.trimStart": "Начало фрагмента",
	"player.trimStartHint": "Перетащите, чтобы задать начало фрагмента",
	"player.trimEnd": "Конец фрагмента",
	"player.trimEndHint": "Перетащите, чтобы задать конец фрагмента",

	"keys.space": "Пробел",
	"keys.toggle": "Пуск или пауза",
	"keys.skip": "Назад или вперёд на {seconds} с",
	"keys.steps": "Предыдущий или следующий шаг",
	"keys.problems": "Следующая или предыдущая ошибка или сигнал",
	"keys.speed": "Медленнее или быстрее",

	"marker.error": "Ошибка",
	"marker.signal": "Сигнал",
	"marker.action": "Шаг",
	"marker.navigation": "Загрузка страницы",
	"marker.tab": "Вкладка",
	"marker.commentKind": "Комментарий",
	"marker.screenshot": "Скриншот",

	"tabs.name": "Вкладка {number}",

	"signal.deadClick": "После нажатия на «{label}» ничего не изменилось",
	"signal.rageClick": "{count}+ нажатий на «{label}» за {seconds} с",
	"signal.cpuBusy":
		"Основной поток загружен более чем на {share}% в течение {seconds} с",
	"signal.memoryGrowth": "JS heap вырос с {from} до {to}",
	"signal.longFrame": "Страница зависла на {seconds} с",
	"signal.longFrameAfter":
		"Страница зависла на {seconds} с после {action} «{label}»",
	"signal.action.click": "нажатия на",
	"signal.action.input": "ввода в",
	"signal.action.submit": "отправки формы",
	"signal.action.keydown": "нажатия клавиши",
	"signal.scriptIn": "{name} в {file}",
	"signal.errorInSuccess": "{request} → {status}, но в ответе ошибка: {error}",
	"signal.slowRequest": "{request} выполнялся {seconds} с",
	"signal.heavyAnswer": "{request} вернул {size} КБ",
	"signal.heavyUncompressed": "{request} вернул {size} КБ без сжатия",

	"unit.megabytes": "{value} МБ",

	"issues.cookieNotSent": "кука {name} не отправлена: {reasons}",
	"issues.cookieRejected": "Set-Cookie {name} отклонён: {reasons}",

	"step.click": "Нажатие на",
	"step.input": "Ввод в",
	"step.submit": "Отправка формы",
	"step.keydown": "Нажатие клавиши",
	"step.withLabel": "{verb} «{label}»",
	"step.tabOpened": "Открыта: {tab}",
	"step.tabActivated": "Переход: {tab}",
	"step.tabClosed": "Закрыта: {tab}",
	"step.navigated": "Переход на",
	"marker.screenshotOf": "Скриншот ({trigger})",

	"event.key": "клавиша {key}",
	"event.navigation": "переход на {url}",
	"event.tab":
		"вкладка {number}: {action, select, opened {открыта} activated {выбрана} closed {закрыта} other {{action}}}",
	"event.pluginError": "ошибка {plugin}: {message}",
	"event.issue": "проблема Chrome {code}",
	"event.longFrame": "долгий кадр {ms} мс",
	"event.screenshot": "скриншот ({trigger})",
	"event.video": "видео",
	"event.replay": "запись DOM",

	"unit.bytes": "{value} Б",
	"unit.kilobytes": "{value} КБ",
	"unit.ms": "{value} мс",
	"unit.seconds": "{value} с",

	"list.empty": "Ничего не записано.",
	"list.showEarlier":
		"↑ {count, plural, one {# строка} few {# строки} other {# строк}} до отрезка",
	"list.hideEarlier":
		"↑ Скрыть {count, plural, one {# строку} few {# строки} other {# строк}} до отрезка",
	"list.showLater":
		"↓ {count, plural, one {# строка} few {# строки} other {# строк}} после отрезка",
	"list.hideLater":
		"↓ Скрыть {count, plural, one {# строку} few {# строки} other {# строк}} после отрезка",
	"list.contextErrors":
		"{count, plural, one {# ошибка} few {# ошибки} other {# ошибок}}",
	"list.outsideReplay": "Вне экспортированного отрезка: реплея в это время нет",
	"list.emptyPart": "В экспортированном отрезке ничего нет.",
	"list.commentCount":
		"{count, plural, one {# комментарий к этой строке} few {# комментария к этой строке} other {# комментариев к этой строке}}",
	"list.commentRow": "Прокомментировать эту строку",

	"frames.summary": "Кадр {duration} мс, ввод заблокирован на {blocking} мс",
	"frames.bar": "Скрипты — {scripts} мс, стили и макет — {layout} мс",
	"frames.forcedLayout": "принудительный перерасчёт макета {ms} мс",

	"vitals.good": "хорошо",
	"vitals.needsImprovement": "требует улучшения",
	"vitals.poor": "плохо",

	"metric.cpu": "Основной поток",
	"metric.heap": "JS heap",
	"metric.nodes": "DOM-узлы",
	"metric.overTime": "{metric} во времени",
	"metric.label": "Метрика производительности",
	"metric.noSample": "в этот момент нет замера",
	"metric.busy": "занят на {percent}%",
	"metric.nodeCount":
		"{count, plural, one {# узел} few {# узла} other {# узлов}}",

	"info.chapters": "Эпизоды",
	"info.chaptersHint":
		"Отчёт, разбитый на эпизоды по загрузкам страниц, переключениям вкладок и паузам. Нажмите на строку, чтобы перейти к этому моменту.",
	"info.steps": "{count, plural, one {# шаг} few {# шага} other {# шагов}}",
	"info.failedRequests":
		"{count, plural, one {# неудачный запрос} few {# неудачных запроса} other {# неудачных запросов}}",
	"info.errors":
		"{count, plural, one {# ошибка} few {# ошибки} other {# ошибок}}",
	"info.signalCount":
		"{count, plural, one {# сигнал} few {# сигнала} other {# сигналов}}",
	"info.signals": "Сигналы",
	"info.signalsHint":
		"Подозрительные моменты без явной ошибки. N и Shift+N переключают между ними. Пороги: {clicks}+ нажатий за {window} мс, никаких изменений через {dead} мс после нажатия, ответы дольше {slow} мс или больше {heavy} КБ, кадры, блокирующие ввод на {blocking} мс.",
	"info.screenshots": "Скриншоты",
	"info.screenshotsHint":
		"Настоящие снимки браузера QA. Нажмите на скриншот, чтобы показать его поверх записи.",
	"screenshot.at": "Скриншот на {time}",
	"info.pageLoads": "Загрузки страниц",
	"info.pageLoadsHint":
		"Web Vitals каждой загрузки страницы, цвет — по порогам web.dev. Нажатие переводит плеер к моменту и обводит элемент.",
	"info.longFrames": "Долгие кадры",
	"info.longFramesHint":
		"Основной поток не отрисовывал страницу и блокировал ввод {blocking} мс или дольше; Chrome указывает виновные скрипты.",
	"info.pluginErrors": "Ошибки плагинов",
	"info.details": "Об отчёте",
	"info.saved": "Сохранён",
	"info.mode": "Режим",
	"info.browser": "Браузер",
	"info.window": "Окно",
	"info.language": "Язык",
	"info.plugins": "Плагины с данными",
	"info.none": "нет",
	"info.untitled": "без названия",
	"info.openedFrom": "открыта из T{tab}",
	"info.closed": "закрыта",
	"info.savedHere": "отчёт сохранён отсюда",
	"info.visited": "Посещённые адреса",
	"info.performance": "Производительность",
	"info.performanceHint":
		"Метрики CDP показанной вкладки за время записи: данные одного отчёта, а не бенчмарк.",
	"info.overWindow": "{change} за время записи",
	"info.recording": "Запись",
	"info.recordingHint":
		"Во что запись обошлась странице и чем boom пожертвовал, чтобы её не тормозить.",
	"info.fullSnapshot": "Полный снимок",
	"info.upTo": "до {ms} мс",
	"info.heavy": "тяжёлый",
	"info.batch": "Сериализация пакета",
	"info.degraded": "Упрощённая запись",
	"info.degradedFrom":
		"с {time}: снимки реже, движения мыши и прокрутка менее точные, новые стили не встраиваются",
	"info.buffer": "Буфер",
	"info.bufferFull": "переполнен: события до {time} удалены раньше срока",
	"info.machine": "Компьютер",
	"info.cores": "{count, plural, one {# ядро} few {# ядра} other {# ядер}}",
	"info.memory": "{value} ГБ памяти",

	"player.video": "Видео вкладки",

	"sentry.event": "Событие Sentry",
	"sentry.project": "проект {project}",
	"sentry.open": "Открыть в Sentry",
	"sentry.unknown": "неизвестный Sentry",
	"sentry.maybeDropped":
		"Страница его отправила, но Sentry мог его отбросить (сэмплирование, лимит запросов).",

	"console.level.all": "Все уровни",
	"console.level.error": "Ошибки",
	"console.level.warn": "Предупреждения",
	"console.level.info": "Информация",
	"console.level.log": "Логи",
	"console.level.debug": "Отладка",
	"console.filter": "Фильтр сообщений",
	"console.level": "Уровень",
	"console.show": "Показать",
	"console.navigations": "Переходы по страницам",
	"console.navigationsHint":
		"Строка для каждой загрузки страницы и смены адреса внутри неё",
	"console.issues": "Проблемы Chrome",
	"console.issuesHint":
		"Вкладка Issues в DevTools: CSP, устаревшие API, смешанный контент",
	"console.issueBadge": "проблема",
	"console.inPage": "(без перезагрузки, {cause})",
	"console.sentHint": "Страница отправила эту ошибку в Sentry",

	"common.copy": "Скопировать",
	"common.copied": "Скопировано",

	"network.filter": "Фильтр по URL, операции GraphQL или trace ID",
	"network.errorsOnly": "Только ошибки",
	"network.downloadHar": "Скачать HAR",
	"network.all": "Все",
	"network.method": "Метод",
	"network.status": "Статус",
	"network.path": "Путь",
	"network.type": "Тип",
	"network.size": "Размер",
	"network.time": "Время",
	"network.pending": "ожидание",
	"network.mockedHint":
		"Ответ подставлен из загруженного отчёта в режиме подмены: бэкенд этот запрос не получал",
	"network.mocked": "подмена",
	"network.blocked": "заблокирован",
	"network.hasTrace": "Есть trace ID",
	"network.failed": "сбой",
	"network.headers": "Заголовки",
	"network.request": "Запрос",
	"network.response": "Ответ",
	"network.copyLink": "Скопировать ссылку",
	"network.linkCopied": "Ссылка скопирована",
	"network.copyCurl": "Скопировать cURL",
	"network.closeDetails": "Закрыть подробности",
	"network.blockedByChrome": "Заблокировано Chrome",
	"network.redirectTo": "Перенаправление на",
	"network.remoteAddress": "Удалённый адрес",
	"network.protocol": "Протокол",
	"network.answeredBy": "Ответ дал",
	"network.answeredByMock":
		"режим подмены boom: записанный ответ из другого отчёта",
	"network.servedFrom": "Источник ответа",
	"network.notFromServer": "{source}, не с сервера",
	"network.frame": "Фрейм",
	"network.oopFrame": "(фрейм в отдельном процессе или воркер)",
	"network.responseHeaders": "Заголовки ответа",
	"network.requestHeaders": "Заголовки запроса",
	"network.noBody": "Без тела.",
	"network.binary":
		"[двоичные данные: {size, plural, one {# байт} few {# байта} other {# байт}}]",
	"network.truncated": "Обрезано до {kept} из {size}.",

	"export.label": "Экспорт шагов",
	"export.testCase": "Тест-кейс",
	"export.testCaseHint":
		"Кейс Qase в Markdown: название, предусловия, шаги, ожидаемый результат",
	"export.businessCase": "Бизнес-кейс",
	"export.businessCaseHint":
		"Роли, страницы, основной сценарий, сценарии ошибок, тестовые данные",
	"export.playwright": "Тест Playwright",
	"export.playwrightHint":
		"Повторяет шаги на стенде и падает, пока баг не исправят",
	"export.playwrightHar": "Тест Playwright с записанными ответами",
	"export.playwrightHarHint":
		"Дополнительно сохраняет boom.har — тест берёт из него ответы на API-запросы сайта",
	"export.testCaseInstructed": "Тест-кейс по вашей инструкции",
	"export.businessCaseInstructed": "Бизнес-кейс по вашей инструкции",
	"export.instructedHint":
		"Chrome перепишет кейс на этом компьютере; инструкция — в меню «Ещё»",

	"instructions.title": "Инструкции для ИИ",
	"instructions.menuHint":
		"Ваши инструкции для описания бага и кейсов; Chrome применяет их на этом компьютере",
	"instructions.intro":
		"Gemini Nano в Chrome переписывает документ по вашей инструкции прямо на компьютере, ничего не уходит наружу. Модель пишет по-английски, для русского интерфейса Chrome переводит результат. Пустое поле — обычный документ.",
	"instructions.bugDraft": "Описание бага",
	"instructions.testCase": "Тест-кейс",
	"instructions.businessCase": "Бизнес-кейс",
	"instructions.placeholder":
		"Например: короткие шаги без селекторов, добавь строку Severity",
	"instructions.save": "Сохранить",
	"instructions.cancel": "Отмена",
	"instructions.notSaved": "Инструкции не сохранились: {reason}",
	"instructions.copyDraft": "Скопировать описание бага по инструкции",
	"instructions.copyDraftHint":
		"Chrome перепишет описание бага на этом компьютере, затем boom его скопирует",
	"instructions.draftCopied": "Описание бага по инструкции скопировано",
	"instructions.downloading":
		"Chrome скачивает модель, один раз: {loaded, number, percent}",
	"instructions.writing": "Chrome пишет по вашей инструкции…",
	"instructions.failed": "Chrome не написал документ: {reason}",

	"draft.summary": "Краткое описание",
	"draft.tbd": "Уточнить",
	"draft.tbdExpected": "Уточнить: ожидаемое поведение",
	"draft.tbdActual": "Уточнить: фактический результат",
	"draft.tbdTitle": "Уточнить: действие и некорректный результат",
	"draft.steps": "Шаги воспроизведения",
	"draft.preconditions": "Предусловия: {list}",
	"draft.open": "Открыть {url}",
	"draft.expected": "Ожидаемый результат",
	"draft.actual": "Фактический результат",
	"draft.requestNoise":
		"Сбоев сторонних запросов и заблокированных картинок и шрифтов: {count}, см. отчёт → Сеть",
	"draft.scriptNoise":
		"Ошибок в консоли из сторонних скриптов (виджеты, реклама): {count}, см. отчёт → Консоль",
	"draft.artifacts": "Артефакты",
	"draft.reportFile":
		"Отчёт boom: {file} (запись, консоль, сеть, состояние приложения, окружение{tabs, plural, =0 {} other {; вкладок: #}})",
	"draft.stand": "стенд {stand}",
	"draft.checkSignal": "Проверить, сигнал boom: {label}",
	"draft.tabOpens": "Страница открывает новую вкладку {url}",
	"draft.goToTab": "Перейти на вкладку {url}",
	"draft.type": "Ввести «{value}» в «{label}»",
	"draft.submit": "Отправить форму «{label}»",
	"draft.click": "Нажать «{label}»",
	"draft.browser": "браузер",
	"draft.window": "окно {size}",
	"draft.mobile": "мобильный {browser}",
	"draft.desktop": "десктопный {browser}",
	"draft.language": "язык {language}",
	"draft.identifiers": "Идентификаторы",
	"draft.files": "(файлы: {list})",
	"draft.comments": "Комментарии QA",

	"case.anonymous": "Пользователь без входа",
	"case.noData": "нет",

	"test.expected": "Ожидаемый результат: уточнить",
	"test.generated":
		"Сгенерировано boom по {url}. Проверьте тестовые данные, прежде чем добавлять тест в репозиторий.",
	"test.goToTab": "Перейти на вкладку {number}",
	"test.submit": "Отправка «{label}»: форму отправил предыдущий клик или Enter",
	"test.password": "вход: пароли в отчёте скрыты",
	"test.failedAnswer": "{request} в отчёте вернул {status}",

	"state.view": "Вид состояния",
	"state.now": "В выбранный момент",
	"state.changes": "Изменения",
	"state.title": "Состояние в выбранный момент",
	"state.noSnapshot": "До этого момента плагины не сделали ни одного снимка.",
	"state.pluginEvents": "События плагинов",
	"state.noChanges":
		"Состояние не менялось: плагины записали по одному снимку на ключ или ни одного.",
	"state.watchPlaceholder": "Путь для отслеживания, например cart.items",
	"state.watch": "Отслеживать путь",
	"state.neverChanged": "Этот путь ни разу не менялся.",
	"state.actions":
		"{count, plural, one {# действие} few {# действия} other {# действий}}: {list}",

	"env.stand": "Стенд",
	"env.sentryTunnel": "туннель",
	"env.routing": "Куки маршрутизации",
	"env.routingNote":
		"Сниппет ставит эти куки на стенде и перезагружает страницу — разработчик откроет баг с теми же ветками бэкенда и группами экспериментов.",
	"env.copySnippet": "Скопировать сниппет окружения",
	"env.snippetCopied":
		"Сниппет скопирован: вставьте его в консоль DevTools на стенде",
	"env.restoreStorage": "Также восстановить localStorage для {origin}",
	"env.noRouting": "Кук маршрутизации нет: стенд отдаёт ветки по умолчанию.",
	"env.pageCookies": "Куки страницы",
	"env.pageCookiesNote":
		"Куки, которые меняют вид страницы или скрывают попапы и баннеры.",
	"env.storage": "Хранилище",
	"env.storageNote":
		"Web Storage основного документа по origin — на момент последнего включения, загрузки страницы или сохранения перед текущей позицией плеера. Значения JSON показаны в разобранном виде.",
	"env.cut": "(обрезано, всего символов: {length})",
	"env.identifiers": "Идентификаторы",
	"env.identifiersNote":
		"Идентификаторы, которые плагины нашли в отчёте, по времени. Нажатие переводит плеер к первому запросу с этим идентификатором.",
	"env.links": "Ссылки",
	"env.linksNote": "Ссылки, которые плагины собрали из идентификаторов отчёта.",

	"diff.sum.environment": "Окружение: {change}",
	"diff.sum.steps": "Шаги расходятся с шага {step}: {a} | {b}",
	"diff.sum.failedA": "Упал только в A: {request}",
	"diff.sum.failedB": "Упал только в B: {request}",
	"diff.sum.consoleA": "Ошибка консоли только в A: {text}",
	"diff.sum.consoleB": "Ошибка консоли только в B: {text}",
	"diff.sum.request": "Запрос {subject}: {difference}",
	"diff.sum.response": "Ответ {subject}: {change}",
	"diff.sum.state": "Состояние {subject}: {change}",
	"diff.onlyInA": "{path} только в A: {value}",
	"diff.onlyInB": "{path} только в B: {value}",
	"diff.field.status": "статус",
	"diff.field.failure": "сбой",
	"diff.field.server": "сервер",
	"diff.none": "нет",
	"diff.body": "(тело)",
	"diff.chars": "символов: {count}",

	"diff.empty": "Откройте второй отчёт через «Сравнить с другим отчётом…».",
	"diff.stop": "Закончить сравнение",
	"diff.match":
		"Отчёты совпадают: окружение, шаги, ответы и состояние одинаковы.",
	"diff.causes": "Сначала самые вероятные причины",
	"diff.steps": "Шаги",
	"diff.stepsNote":
		"Совпавшие шаги стоят рядом, шаг только одного прогона выделен. С первого такого шага прогоны расходятся.",
	"diff.requests": "Запросы",
	"diff.inA": "Только в A",
	"diff.inB": "Только в B",
	"diff.console": "Ошибки консоли",
	"diff.state": "Состояние в конце",
	"diff.more":
		"{count, plural, one {Ещё # изменение} few {Ещё # изменения} other {Ещё # изменений}}",

	"search.placeholder": "Поиск по отчёту",
	"search.matchCase": "Учитывать регистр",
	"search.regex": "Регулярное выражение",
	"search.results":
		"{count, plural, =0 {Ничего не найдено} one {# результат} few {# результата} other {# результатов}}",
	"search.all": "Все",
	"search.indexing": "Индексирую слова…",
	"search.pageText": "Текст страницы",

	"screenshot.download": "Скачать",
	"screenshot.downloadDrawing": "Скачать с рисунком",
	"screenshot.back": "Вернуться к записи",

	"landing.pageTitle": "boom: баг уже записан",
	"landing.reportFile": "Файл отчёта",
	"landing.drop": "Перетащите отчёт сюда",
	"landing.release": "Отпустите, чтобы открыть",
	"landing.dropChoose": "или нажмите и выберите файл .boom.zip.",
	"landing.dropLocal": "Он откроется прямо в браузере и никуда не уйдёт.",
	"landing.eyebrow": "Open source · расширение Chrome",
	"landing.title": "Баг уже записан",
	"landing.lead":
		"boom — видеорегистратор для QA в Chrome. Он хранит последние пять минут вкладки тестового стенда, а одно нажатие превращает баг в файл отчёта.",
	"landing.openDemo": "Открыть демо-отчёт",
	"landing.install": "Установить boom",
	"landing.demoOpening": "Открываем демо-отчёт…",
	"landing.demoLoading": "Загружаем демо-отчёт… {progress}",
	"landing.cta":
		"Ещё сомневаетесь? Откройте настоящий отчёт о промокоде, который не принял демо-магазин.",
	"landing.ctaWord": "смотреть",
	"landing.footerInstall": "Установка и обновление",
	"landing.footerDemo": "Демо-отчёт",
	"landing.footerNote":
		"Отчёты открываются прямо в браузере. Страница никуда их не отправляет.",

	"landing.stage": "Этап",
	"landing.arm": "Включить",
	"landing.armClause": "Сначала один раз включите запись во вкладке",
	"landing.armDetail":
		"Нажмите на значок boom на странице стенда, затем «Включить и перезагрузить». Пока boom пишет, Chrome показывает жёлтую плашку.",
	"landing.debugBar": "Расширение «boom» отлаживает этот браузер",
	"landing.cancel": "Отмена",
	"landing.armButton": "Включить и перезагрузить",
	"landing.armNote": "Хранит последние 5 минут этой вкладки",
	"landing.test": "Тестируйте",
	"landing.testClause": "Потом тестируйте как обычно",
	"landing.testDetail":
		"Без записи экрана и без повторения шагов. Последние пять минут остаются в браузере и ждут, когда появится баг.",
	"landing.bufferNote": "из последних 5:00 хранятся в браузере",
	"landing.press": "Нажмите",
	"landing.pressClause": "Заметили баг — нажмите три клавиши",
	"landing.pressDetail":
		"Откроется редактор с тем, что только что произошло. Оставьте нужный фрагмент, прокомментируйте запрос, нарисуйте поверх страницы.",
	"landing.pressNote":
		"Редактор откроется с последними 5 минутами. Обрежьте, прокомментируйте, экспортируйте.",
	"landing.handOver": "Передайте",
	"landing.handOverClause": "Передайте один файл",
	"landing.handOverDetail":
		"Один zip с записью, консолью, сетью, состоянием и данными стенда. Разработчик перетащит его сюда и увидит то же, что и вы.",
	"landing.handOverNote": "Вставьте описание в трекер и приложите файл.",

	"landing.part.replay": "Запись",
	"landing.part.replayFact":
		"Видео вкладки поверх настоящего DOM: HTML любого момента можно открыть в DevTools. Вкладки, которые открыла страница, попадают в тот же отчёт.",
	"landing.part.timeline": "Шкала времени",
	"landing.part.timelineFact":
		"Ошибки, сигналы, шаги и скриншоты на одной шкале. N — к следующей проблеме.",
	"landing.part.infoFact":
		"Эпизоды, медленные ответы, скриншоты и Web Vitals каждой загрузки страницы.",
	"landing.part.networkFact":
		"Каждый запрос с заголовками, телами и таймингами. cURL для одного запроса, HAR — для всех.",
	"landing.shotAlt":
		"{part} в отчёте boom об отклонённом промокоде в демо-магазине",
	"landing.showcase": "Что получит разработчик",

	"landing.board": "Быстрее к причине",
	"landing.tile.problems": "Проблемы видны сразу",
	"landing.tile.problemsLine":
		"Упавшие запросы, клики без результата, ошибки внутри ответа 200, зависшая страница.",
	"landing.tile.diff": "Два прогона — одно сравнение",
	"landing.tile.diffLine": "Запишите и рабочий случай, и сломанный.",
	"landing.tile.diffElement":
		"{count, plural, one {# отличие} few {# отличия} other {# отличий}}",
	"landing.tile.backend": "Бэкенд в один клик",
	"landing.tile.backendLine": "По ID запроса — сразу в Sentry и логи.",
	"landing.tile.test": "Баг превращается в тест",
	"landing.tile.testLine":
		"Тест Playwright, который падает, пока баг не исправят.",
	"landing.tile.testElement": "1 упал",
	"landing.tile.answers": "Записанные ответы",
	"landing.tile.answersLine":
		"Проверьте фикс фронтенда на тех же ответах, что видел QA.",
	"landing.tile.answersElement": "Режим подмены",
	"landing.tile.draft": "Описание бага уже готово",
	"landing.tile.draftLine": "Шаги, сбои и идентификаторы по шаблону QA.",
	"landing.tile.private": "Ничего не уходит из браузера",
	"landing.tile.privateLine":
		"boom ничего не отправляет в сеть и скрывает пароли.",
	"landing.tile.privateElement": "0 запросов",

	"landing.installTitle": "Установка одной командой",
	"landing.installLead":
		"Без прав администратора. boom обновляется сам раз в час и перезапускается, когда ни одна вкладка не пишет.",
	"landing.unix": "macOS и Linux",
	"landing.inTerminal": "В терминале",
	"landing.inPowerShell": "В PowerShell",
	"landing.installSteps":
		"Затем один раз в <code>chrome://extensions</code>: включите режим разработчика и не выключайте его, перетащите на страницу папку <b>extension</b>, которую открыла команда, и закрепите boom на панели.",
	"landing.updateNow": "Обновить прямо сейчас",
	"landing.sourceTitle": "Сборка одной командой",
	"landing.sourceLead":
		"boom пока нет в Chrome Web Store. Команде нужны Git и mise.",
	"landing.sourceSteps":
		"Затем один раз в <code>chrome://extensions</code>: включите режим разработчика, нажмите <b>Загрузить распакованное расширение</b>, выберите папку <code>boom/.output/chrome-mv3</code> и закрепите boom на панели.",

	"file.unnamed": "Файл",
	"file.notReport": "{file} — не отчёт boom",
	"file.newer": "Для {file} нужна более новая версия просмотрщика boom",
	"file.damaged": "{file} повреждён: в манифесте указана другая схема",

	"file.schema": "{file}: этот просмотрщик не читает такую схему отчёта",

	"search.navigation": "переход",
	"search.page": "страница",

	"popup.detach.canceled": "Запись остановлена: закрыта плашка отладки.",
	"popup.detach.closed":
		"Запись остановлена: вкладка или её процесс закрылись.",
	"popup.detach.other": "Запись остановлена: {reason}.",
	"popup.debugExported":
		"{count, plural, one {Выгружена # строка} few {Выгружено # строки} other {Выгружено # строк}}",
	"popup.mockLoaded":
		"Ответов для подмены: {answers}. Хосты: {hosts}. Запросы без полного тела ответа ({skipped}) уйдут в сеть.",
	"popup.noHost": "нет",
	"popup.chooseReport": "Выберите файл отчёта…",
	"popup.videoFailed": "Видео не запустилось: {reason}",
	"popup.armMock": "Включить с записанными ответами и перезагрузить",
	"popup.armReload": "Включить и перезагрузить",
	"popup.armReloadHint": "Перезагрузит вкладку и запишет её с первого запроса",
	"popup.armNow": "Включить без перезагрузки",
	"popup.armNowHint":
		"Запись пойдёт с этого момента, состояние страницы сохранится",
	"popup.stop": "Остановить и сохранить отчёт",
	"popup.stopHint": "Скачает запись одним файлом отчёта",
	"popup.openLast": "Открыть запись за {minutes} мин",
	"popup.openLastHint": "Обрезать, прокомментировать и экспортировать отчёт",
	"popup.quickSave": "Сохранить сразу",
	"popup.startRecording": "Начать запись",
	"popup.addVideo": "Добавить видео вкладки",
	"popup.disarm": "Выключить для этой вкладки",
	"popup.status.paused":
		"Запись на паузе: другое расширение встроило в страницу свой фрейм, а такие страницы Chrome записывать не даёт. Последние минуты сохранены, boom продолжит, когда фрейм исчезнет. Чтобы запись не прерывалась, выберите для этого расширения доступ к сайтам «При нажатии на расширение». Кнопки ниже открывают все расширения с фреймами в браузере — Chrome не сообщает, какое из них в этой вкладке.",
	"popup.status.mock":
		"Режим подмены: на API-запросы, которые есть в отчёте {report}, приходят записанные ответы, остальные уходят в сеть. В отчётах этой вкладки подменённые ответы помечены.",
	"popup.status.recording":
		"Записываем эту вкладку и вкладки, которые она открывает. Остановите запись, чтобы сохранить отчёт.",
	"popup.status.armed":
		"Как видеорегистратор, boom хранит запись за {minutes} мин. Заметили баг? Откройте запись, чтобы обрезать, прокомментировать и экспортировать.",
	"popup.status.armedVideo":
		"Как видеорегистратор, boom хранит запись за {minutes} мин вместе с видео вкладки. Заметили баг? Откройте запись, чтобы обрезать, прокомментировать и экспортировать.",
	"popup.status.idle":
		"Включите boom на этой вкладке, чтобы сохранялись запись, консоль, сеть и состояние приложения.",
	"popup.state.paused": "На паузе",
	"popup.state.recording": "Идёт запись",
	"popup.state.armed": "Включён",
	"popup.state.idle": "Выключен",
	"popup.load.large":
		"Буфер этой страницы большой (полный снимок — {ms} мс). Сеть и консоль записываются полностью.",
	"popup.load.heavy":
		"Запись нагружает эту страницу (полный снимок — {ms} мс). Сеть и консоль записываются полностью.",
	"popup.load.degraded":
		"Запись нагружает эту страницу, поэтому boom упрощает запись: снимки реже, движения мыши и прокрутка менее точные, новые стили не встраиваются (полный снимок — {ms} мс). Сеть и консоль записываются полностью.",
	"popup.load.evicted":
		"Буфер переполнен: самые старые события удалены раньше времени.",
	"popup.load.full":
		"Всегда записывать {host} полностью (сработает при следующем включении вкладки)",
	"popup.updateReady": "Доступна новая версия boom {version}.",
	"popup.updateReadyArmed":
		"Доступна новая версия boom {version}. Перезапуск остановит запись этой вкладки.",
	"popup.restart": "Перезапустить boom и обновить",
	"popup.openReport": "Открыть отчёт",
	"popup.openExtension": "Открыть расширение {id}…",
	"popup.copyDraft": "Скопировать описание бага",
	"popup.draftCopied": "Описание скопировано",
	"popup.draftCopiedHint": "Приложите к багу скачанный файл.",
	"popup.keepLast": "Хранить запись за",
	"popup.fewerMinutes": "Меньше минут",
	"popup.moreMinutes": "Больше минут",
	"popup.min": "мин",
	"popup.incognitoOff": "boom не записывает окна инкогнито",
	"popup.openPlugins": "Управление плагинами…",
	"popup.incognitoAllow": "Разрешить…",
	"popup.moreOptions": "Дополнительно",
	"popup.mockTitle": "Ответы из отчёта",
	"popup.mockHint":
		"Включите boom на вкладке с ответами бэкенда из отчёта, чтобы проверить на них фикс фронтенда.",
	"popup.debugLog": "Журнал отладки",
	"popup.debugHint":
		"Файл с описанием того, что делал boom, — чтобы сообщить о проблеме в самом boom. Данных страниц в нём нет.",
	"popup.debugExport": "Выгрузить журнал отладки",

	"editor.pageTitle": "Редактор boom",
}
