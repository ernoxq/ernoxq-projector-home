/* @@@LICENSE
 *
 * Copyright (c) 2020 LG Electronics, Inc.
 *
 * Confidential computer software. Valid license from LG required for
 * possession, use or copying. Consistent with FAR 12.211 and 12.212,
 * Commercial Computer Software, Computer Software Documentation, and
 * Technical Data for Commercial Items are licensed to the U.S. Government
 * under vendor's standard commercial license.
 *
 * LICENSE@@@ */

import QtQuick 2.12
import "../../Components"

FocusScope {

    id: root

    property string appId: ""
    property var objData: ({})

    property bool readyToLoad: true
    property bool placeHolderVisible: !readyToLoad
    property bool isShelfCenterPointOnScreen: false

    signal ready()
    signal updateShelf()

    width: styleSheet.screen.width
    height: styleSheet.topShelf.height
    focus: true

    onActiveFocusChanged: {
        if(activeFocus) {
            if(systemProperties.isTopShelfGuide && !uiController.isEditMode) {
                topShelfGuide.forceActiveFocus();
            } else if (topDefaultAppsGuide.visible && hero.noAdvertisement && (hero.isCheckAdvertisement || !systemProperties.homePromotionOn)) {
                topDefaultAppsGuide.forceActiveFocus();
            } else {
                if (topShelfContainer.lastFocusItem !== undefined) {
                    topShelfContainer.lastFocusItem.forceActiveFocus();
                } else {
                    hero.forceActiveFocus();
                }
            }
        }
    }

    // Loader {

    //     id: topShelfSpinnerLoader

    //     anchors.centerIn: topShelfContainer
    //     active: root.visible && !systemProperties.initTopShelfCompleted

    //     sourceComponent: NewSpinner {
    //         anchors.centerIn: parent
    //         playing: root.visible && !systemProperties.initTopShelfCompleted
    //         bgColor: "#121212"
    //     }
    // }

    TopShelfGuide {

        id: topShelfGuide

        objectName: "topShelfGuide"

        width: parent.width - styleSheet.getRValue(90)
        height: parent.height
        anchors.top: parent.top
        anchors.left: parent.left
        anchors.leftMargin: styleSheet.getRValue(90)
        enabled: visible
        visible: false // grin

        onActiveFocusChanged: {
            if(activeFocus) {

            }
        }

        Keys.onUpPressed: {
            topGlobalAction.forceActiveFocus();
        }

        Keys.onRightPressed: {
            interfaces.audioguide.readText(stringSheet.home_214, true);
        }

        Keys.onLeftPressed: {
            interfaces.audioguide.readText(stringSheet.home_213, true);
        }
    }

    TopDefaultAppsGuide {

        id: topDefaultAppsGuide

        objectName: "topDefaultAppsGuide"

        width: parent.width
        height: parent.height

        heroCheckAdvertisement : hero.isCheckAdvertisement
        noAdvertisement : hero.noAdvertisement

        anchors.top: parent.top
        anchors.left: parent.left
        enabled: visible
        visible: false // grin

        Keys.onUpPressed: {
            topGlobalAction.forceActiveFocus();
        }

        Keys.onDownPressed: {
            if(uiController.mainView.topArea.model.count > 1) {
                uiController.mainView.topArea.currentIndex = 1;
            } else {
                uiController.mainView.appListArea.forceActiveFocus();
            }
        }
    }

    Item {

        id: responseCount

        visible: (systemProperties.isAdCountVisible===true && systemProperties.keyCounter === true)
        anchors.left: parent.left
        anchors.leftMargin : systemProperties.isRTLLocale ? styleSheet.getRValue(155) : styleSheet.getRValue(30);

        ScrollText {
            id: sdxReponse

            width: 125
            height: 25
            text: "ShelfList " + systemProperties.sdxResponseReceived +"/" + systemProperties.sdxRequestReceived
            font.pixelSize: 20
            activateScroll: true
            color: "#e6e6e6"
        }

        ScrollText {
            id: bigBanerText

            width: 150
            height: 25
            text:"BB.Ad  ("+ systemProperties.bigbannerAdRequestCount +"/"+ systemProperties.bigbannerAdResponseCount +"/"+ systemProperties.bigbannerAdNotFound +"/"+ systemProperties.bigbannerAdUnknownErr + ")"
            font.pixelSize: 20
            anchors.left:sdxReponse.right
            anchors.leftMargin:styleSheet.getRValue(10);
            activateScroll: true
            color: "#e6e6e6"
        }

        ScrollText {

            id: recommendedAd

            width: 150
            height: 25
            text:"R.Ad  ("+ systemProperties.recommendedAdRequestCount +"/"+ systemProperties.recommendedAdResponseCount +"/"+ systemProperties.recommendedAdNotFound +"/"+ systemProperties.recommendedAdUnknownErr + ")"
            font.pixelSize: 20
            activateScroll: false
            anchors.left:bigBanerText.right
            anchors.leftMargin:styleSheet.getRValue(10);
            color: "#e6e6e6"
        }
    }

    TopGlobalAction {

        id: topGlobalAction

        objectName: "topGlobalAction"

        width: parent.width - styleSheet.getRValue(72)
        height: styleSheet.topGlobalAction.height

        anchors.horizontalCenter: parent.horizontalCenter

        Keys.onDownPressed: {
            if(hero.noAdvertisement) {
                if(uiController.mainView.topArea.model.count > 1) {
                    if (topDefaultAppsGuide.visible && (hero.isCheckAdvertisement || !systemProperties.homePromotionOn)) {
                        topDefaultAppsGuide.forceActiveFocus();
                    } else {
                        uiController.mainView.topArea.currentIndex = 1;
                    }
                } else {
                    if (topShelfGuide.visible) {
                        topShelfGuide.forceActiveFocus();
                    }  else if (topDefaultAppsGuide.visible && (hero.isCheckAdvertisement || !systemProperties.homePromotionOn)) {
                        topDefaultAppsGuide.forceActiveFocus();
                    } else {
                        uiController.mainView.appListArea.forceActiveFocus();
                    }
                }
            } else {
                if (hero.visible) {
                    hero.forceActiveFocus();
                }
            }
        }

        onActiveFocusChanged: {
            if (activeFocus) {
                topShelfContainer.lastFocusItem = topGlobalAction;
            }
        }
    }

    Item {

        id: topShelfContainer

        property var lastFocusItem: undefined

        objectName: "topShelfContainer"

        anchors.top: topGlobalAction.bottom
        anchors.topMargin: styleSheet.getRValue(12)
        anchors.horizontalCenter: parent.horizontalCenter

        width: styleSheet.topShelf.width
        height: styleSheet.topShelf.height - styleSheet.getRValue(72)
        enabled: visible
        visible: !topShelfGuide.visible

        Rectangle {

            id: bg

            anchors.fill: parent
            color: "transparent"
        }

        Image {

            id: leftBanner

            anchors.left: topShelfContainer.left
            anchors.leftMargin: styleSheet.getRValue(36)
            anchors.verticalCenter: hero.verticalCenter
            width: styleSheet.getRValue(70)
            height: styleSheet.getRValue(240)
            source: leftArrow.hasFocus ? systemProperties.getImageUrl("btn_banner_bg_left_f.png") : systemProperties.getImageUrl("btn_banner_bg_left_n.png")
            asynchronous: true
            mirror: systemProperties.isRTLLocale
            visible: hero.promotionListModel.count > 1 && !hero.noAdvertisement
        }

        ImageButton {

            id: leftArrow

            objectName: "shelfListEditBackButton"

            width: styleSheet.getRValue(108)
            height: styleSheet.getRValue(360)

            anchors.left: topShelfContainer.left
            anchors.leftMargin: styleSheet.getRValue(36)
            anchors.verticalCenter: hero.verticalCenter
            visible: hero.promotionListModel.count > 1 && !hero.noAdvertisement
            label: stringSheet.home_81 + " " + stringSheet.home_106
            source_n: systemProperties.getImageUrl("btn_banner_arrow_left_n.png")
            source_f:  systemProperties.getImageUrl("btn_banner_arrow_left_f.png")
            buttonType: s_type
            mouseActivated: rootWindow.cursorVisible
            bClickEffect: false
            enabled: visible
            bUseMirror: systemProperties.isRTLLocale
            useBackgroundColor: true
            backgroundColor: "transparent"

            onClicked: {
                showClickAnimation();
                hero.changePromotionIndex("left");
            }

            SequentialAnimation {

                id: clickAnimation

                PropertyAnimation {
                    target: leftArrow
                    properties: "scale"
                    to: 0.9
                    duration: 50
                }

                PauseAnimation {
                    duration: 20
                }

                PropertyAnimation {
                    target: leftArrow
                    properties: "scale"
                    to: 1
                    duration: 50
                }

                onRunningChanged: {
                    if(!running)
                        root.selected();
                }
            }

            function showClickAnimation() {
                clickAnimation.restart();
            }
        }

        Image {

            id: rightBanner

            anchors.right: topShelfContainer.right
            anchors.rightMargin: styleSheet.getRValue(36)
            anchors.verticalCenter: hero.verticalCenter
            width: styleSheet.getRValue(70)
            height: styleSheet.getRValue(240)
            source: rightArrow.hasFocus ? systemProperties.getImageUrl("btn_banner_bg_right_f.png") : systemProperties.getImageUrl("btn_banner_bg_right_n.png")
            asynchronous: true
            mirror: systemProperties.isRTLLocale
            visible: hero.promotionListModel.count > 1 && !hero.noAdvertisement
        }

        ImageButton {

            id: rightArrow

            objectName: "shelfListEditBackButton"

            width: styleSheet.getRValue(108)
            height: styleSheet.getRValue(360)

            anchors.right: topShelfContainer.right
            anchors.rightMargin: styleSheet.getRValue(36)
            anchors.verticalCenter: hero.verticalCenter
            visible: hero.promotionListModel.count > 1 && !hero.noAdvertisement
            label: stringSheet.home_81 + " " + stringSheet.home_106
            source_n: systemProperties.getImageUrl("btn_banner_arrow_right_n.png")
            source_f:  systemProperties.getImageUrl("btn_banner_arrow_right_f.png")
            buttonType: s_type
            mouseActivated: rootWindow.cursorVisible
            bClickEffect: false
            enabled: visible
            bUseMirror: systemProperties.isRTLLocale
            useBackgroundColor: true
            backgroundColor: "transparent"

            onClicked: {
                showClickAnimation();
                hero.changePromotionIndex("right");
            }

            SequentialAnimation {

                id: clickAnimationRight

                PropertyAnimation {
                    target: rightArrow.img
                    properties: "scale"
                    to: 0.9
                    duration: 50
                }

                PauseAnimation {
                    duration: 20
                }

                PropertyAnimation {
                    target: rightArrow.img
                    properties: "scale"
                    to: 1
                    duration: 50
                }

                onRunningChanged: {
                    if(!running)
                        root.selected();
                }
            }

            function showClickAnimation() {
                clickAnimationRight.restart();
            }
        }


        // grin: greeting and weather in place of the promotion banner
        Item {
            id: grinGreeting
            anchors.fill: hero
            property string hello: ""
            property string clock: ""
            property string wx: ""

            function chisinauNow() {
                // Chișinău: UTC+2, UTC+3 from the last Sunday of March to the last Sunday of October.
                var d = new Date(), y = d.getUTCFullYear();
                function lastSunday(m) { var x = new Date(Date.UTC(y, m + 1, 0, 1)); x.setUTCDate(x.getUTCDate() - x.getUTCDay()); return x.getTime(); }
                var t = d.getTime(), off = (t >= lastSunday(2) && t < lastSunday(9)) ? 3 : 2;
                return new Date(t + off * 3600000);
            }
            function update() {
                var n = chisinauNow(), h = n.getUTCHours(), m = n.getUTCMinutes();
                hello = (h >= 5 && h < 12 ? "Доброе утро" : h >= 12 && h < 18 ? "Добрый день" : h >= 18 && h < 23 ? "Добрый вечер" : "Доброй ночи") + ", Дмитрий и Эмма";
                clock = (h < 10 ? "0" : "") + h + ":" + (m < 10 ? "0" : "") + m;
            }
            function loadWeather() {
                var x = new XMLHttpRequest();
                x.onreadystatechange = function () {
                    if (x.readyState !== XMLHttpRequest.DONE || x.status !== 200) return;
                    try {
                        var j = JSON.parse(x.responseText).current;
                        var names = { 0: "ясно", 1: "ясно", 2: "облачно", 3: "пасмурно", 45: "туман", 48: "туман", 51: "морось", 53: "морось", 55: "морось",
                            61: "дождь", 63: "дождь", 65: "ливень", 71: "снег", 73: "снег", 75: "снегопад", 80: "ливень", 81: "ливень", 82: "ливень", 95: "гроза" };
                        grinGreeting.wx = "Кишинёв  " + Math.round(j.temperature_2m) + "°" + (names[j.weather_code] ? "  ·  " + names[j.weather_code] : "");
                    } catch (e) {}
                };
                x.open("GET", "https://api.open-meteo.com/v1/forecast?latitude=47.01&longitude=28.86&current=temperature_2m,weather_code");
                x.send();
            }
            FontLoader { id: grinBold; source: "file:///media/developer/apps/usr/palm/services/md.grin.lghome.service/homepatch/Montserrat-900.ttf" }
            FontLoader { id: grinRegular; source: "file:///media/developer/apps/usr/palm/services/md.grin.lghome.service/homepatch/Montserrat-600.ttf" }
            Timer { interval: 20000; running: true; repeat: true; triggeredOnStart: true; onTriggered: grinGreeting.update() }
            Timer { interval: 1800000; running: true; repeat: true; triggeredOnStart: true; onTriggered: grinGreeting.loadWeather() }

            Text {
                id: grinHello
                anchors.left: parent.left
                anchors.leftMargin: styleSheet.getRValue(24)
                anchors.verticalCenter: parent.verticalCenter
                anchors.verticalCenterOffset: -styleSheet.getRValue(26)
                text: grinGreeting.hello
                color: "#ffffff"
                font.family: grinBold.name
                font.pixelSize: styleSheet.getRValue(54)
            }
            Text {
                anchors.left: grinHello.left
                anchors.top: grinHello.bottom
                anchors.topMargin: styleSheet.getRValue(12)
                text: grinGreeting.wx
                color: "#e6ffffff"
                font.family: grinRegular.name
                font.pixelSize: styleSheet.getRValue(28)
            }
            Text {
                anchors.right: parent.right
                anchors.rightMargin: styleSheet.getRValue(24)
                anchors.verticalCenter: grinHello.verticalCenter
                text: grinGreeting.clock
                color: "#ffffff"
                font.family: grinBold.name
                font.pixelSize: styleSheet.getRValue(72)
            }
        }

        Hero {

            id: hero

            objectName: "heroBanner"

            property real startVideo: topArea.atYBeginning ? 10 : 0
            property bool transitionShelfListRunning: shelfListContainer.transitionShelfListRunning
            property bool shelfListStateApp: shelfListContainer.state === "app"
            property bool isHomeShown: uiController.homeShown
            property bool readyToShowHeroPromotion: systemProperties.readyToShowHeroPromotion
            property bool shelfListState: shelfListContainer.state

            appId: root.appId
            anchors.top: topGlobalAction.bottom
            anchors.topMargin: styleSheet.getRValue(18)
            anchors.horizontalCenter: parent.horizontalCenter
            width: styleSheet.hero.width
            height: styleSheet.hero.height
            isOnScreen: false
            playCondition: false
            visible: false

            Behavior on startVideo {
                NumberAnimation { duration: 500 }
            }

            Keys.onUpPressed: {
                if (topGlobalAction.visible) {
                    topGlobalAction.forceActiveFocus();
                }
            }

            Keys.onRightPressed: {

            }

            Keys.onLeftPressed: {

            }

            onActiveFocusChanged: {
                if (activeFocus) {
                    if(hero.noAdvertisement) {
                        if (topGlobalAction.visible) {
                            topGlobalAction.forceActiveFocus();
                        }
                    } else {
                        topShelfContainer.lastFocusItem = hero;
                    }
                }
            }
        }

    }

    function initialize() {
        hero.initialize();
        topGlobalAction.initialize();
    }

    function reset() {
        hero.reset();
        topGlobalAction.reset();
        topShelfContainer.lastFocusItem = undefined;
    }

    Connections {
        target: uiController
        ignoreUnknownSignals: true

        onSetVoiceControlContext: {

            var intents = [];
            var selectables = [];
            var removables = [];

            if(hero.playCondition) {
                selectables.push({
                                     "itemId": root.objData.shelfId + "=" + "hero",
                                     "value": [stringSheet.home_15]
                                 });
            } else {

            }

            for (var i = 0; i < topGlobalAction.topGlobalActionModel.count; i++) {
                selectables.push({
                                     "itemId": root.objData.shelfId + "=" + topGlobalAction.topGlobalActionModel.get(i).entry.type,
                                     "value": [topGlobalAction.topGlobalActionModel.get(i).entry.label]
                                 });
            }

            var select = {
                "intent": "Select",
                "isActiveFocus": false,
                "items": selectables
            };

            intents.push(select);

            uiController.pushIntents(root.objData.shelfId, intents, isShelfCenterPointOnScreen);
        }

        onPerformVoiceControl: {
            printLog("performVoiceControl " +action.intent +" " + action.itemId)
            var result = true;
            var actionItem = [];
            if(action.itemId.indexOf('=') !== -1) {
                actionItem = action.itemId.split("=");
            }

            if(actionItem.length !== 0 && actionItem[0] !== root.objData.shelfId) return;

            switch(action.intent) {
            case "Select":
                switch(actionItem[1]) {
                case "hero":
                    hero.selectPromotion();
                    break;
                default:
                    for (var i = 0; i < topGlobalAction.topGlobalActionModel.count; i++) {
                        if (topGlobalAction.topGlobalActionModel.get(i).entry.type === actionItem[1]) {
                            topGlobalAction.barList.currentIndex = i;
                            topGlobalAction.barList.currentItem.barButton.selected();
                            break;
                        }
                    }
                }
                break;
            default:
                return;
            }
            reportAction(result, "");
        }
    }
}
