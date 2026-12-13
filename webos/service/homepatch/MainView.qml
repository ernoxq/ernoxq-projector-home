/* @@@LICENSE
 *
 * Copyright (c) 2018 LG Electronics, Inc.
 *
 * Confidential computer software. Valid license from LG required for
 * possession, use or copying. Consistent with FAR 12.211 and 12.212,
 * Commercial Computer Software, Computer Software Documentation, and
 * Technical Data for Commercial Items are licensed to the U.S. Government
 * under vendor's standard commercial license.
 *
 * LICENSE@@@ */

import QtQuick 2.12
import QtGraphicalEffects 1.12
import "../Components"
import "../"
import "Main"
import "EditMode"

FocusScope {

    id: root

    property var main
    property alias shelfList: shelfList
    property alias shelfListContainer: shelfListContainer
    property alias topArea: topArea
    property alias editMenu: editMenuLoader.item
    property alias recents: recentsLoader.item
    property alias settingPopup: settingPopup
    property alias appListArea: appListArea
    property bool isHalfMode: false
    property alias editMenuLoaderStatus: editMenuLoader.status
    property bool showFooterButton: root.state === "main" && ((topArea.model.count + shelfList.model.count) > 2)
    property bool needResetModel: false
    property string stateBeforeTopShelfGuide: ""

    property GlobalStyle styleSheet: GlobalStyle {}

    // topArea
    property int topAreaYPos: styleSheet.getRValue(22)
    property int topAreaHeight: {
        if (isHalfMode) {
            return styleSheet.getRValue(480);
        } else {
            if (topArea.count === 1) {
                if (systemProperties.isTopShelfGuide) {
                    return styleSheet.getRValue(578);
                } else {
                    return styleSheet.getRValue(557);
                }
            } else {
                return styleSheet.getRValue(864);
            }
        }
    }

    signal hideTransitonFinished()
    signal setShelfListModel(var viewState)
    signal resetShelves()
    signal clearShelfModel()
    signal allShelfListUpdate()

    LayoutMirroring.enabled: systemProperties.isRTLLocale
    LayoutMirroring.childrenInherit: true

    onVisibleChanged: {
        printLog(">>>>> mainView visible changed :" +visible);
    }

    focus: true

    Connections {
        target : systemProperties

        onNetworkConnectedChanged: {
            if(systemProperties.networkConnected){
                checkTopShelfGeneralGuide();
                interfaces.livetv.getChannelPreview();
            }
        }

        onEulaStatusChanged: {
            if(systemProperties.eulaStatus.generalTermsAllowed)
                checkTopShelfGeneralGuide();
        }

        onIsTopShelfGuideChanged: {
            console.log("systemProperties.isTopShelfGuide " + systemProperties.isTopShelfGuide)
            if(!systemProperties.isTopShelfGuide) {
                if(root.stateBeforeTopShelfGuide === "list"){
                    shelfListContainer.state = "list";
                } else  {
                    shelfListContainer.state = "app";
                }
            }
        }

        onIsContentRecommendationChanged : {
            if (!uiController.homeShown && uiController.currentMode === "main") {
                root.needResetModel = true;
            }

            if(systemProperties.isContentRecommendation && systemProperties.homePromotionOn){
                interfaces.promotion.requestRecommendedAdData();
            }

            shelfListContainer.state = "app";
            if(!uiController.isEditMode && !uiController.isRecentMode){
                appListArea.forceActiveFocus();
            }
            interfaces.application.updateContentRecommendationShelf();
        }

        onInitTopShelfCompletedChanged: {
            checkTopShelfGeneralGuide();
        }

        onShelfListDataSDXChanged: {
            if (systemProperties.shelfListDataSDX.length > 0) {
                if (!systemProperties.isContentRecommendation) {
                    interfaces.advertisement.makeAdBanner();
                }
            }
        }

        onTopShelfGuideNetworkConditionChanged: {
            console.log("[HOME_INIT] topShelfGuideNetworkCondition : " + systemProperties.topShelfGuideNetworkCondition);
            if (systemProperties.topShelfGuideNetworkCondition) {
                checkTopShelfGeneralGuide();
            }
        }

        onNotiPicturePopupChanged: {
            if (systemProperties.notiPicturePopup) {
                var params = {
                    "message": stringSheet.home_260,
                    "buttons": [
                        {"position": "right", "label": stringSheet.home_7}
                    ],
                    "modal": true
                };
                console.log("[InitPopup] createAlertPopup(picture)");

                interfaces.application.createAlert(params);
            }
        }

        onNotiLegalPopupChanged: {
            console.log("[InitPopup]systemProperties.notiLegalPopup :" + systemProperties.notiLegalPopup);
            if (systemProperties.notiLegalPopup) {
                var params = {
                    "message": stringSheet.home_292 + " " + stringSheet.home_293,
                    "buttons": [
                        {"position": "left", "label": stringSheet.home_14},
                        {
                            "position": "right",
                            "onclick": "luna://com.webos.applicationManager/launch",
                            "params": {"id":"com.webos.app.home", "params":{"activateType": "editMode"}},
                            "label": stringSheet.home_294,
                            "focus": true
                        }
                    ],
                    "modal": true
                };
                console.log("[InitPopup] createAlertPopup(DEU)" +"123");

                interfaces.application.createAlert(params);
            }
        }

        onNeedClearShelfModelChanged:{
            if(systemProperties.needClearShelfModel){
                root.clearShelfModel();
            }
        }
    }

    Loader {

        id: editMenuLoader

        anchors.fill: parent
        active: uiController.mainRibbonReady
        asynchronous: true

        sourceComponent: EditMainMenu {

            anchors.fill: parent
            enabled: uiController.isEditMode
            visible: enabled

            onEnabledChanged: {
                if(!enabled) uiController.setEditModeState("none");
            }

            onHomeEditMainMenuClosed: {
                console.log("[HOME_EDIT] homeEditMainMenuClosed shelfListContainer.state : " + shelfListContainer.state);
                if (shelfListContainer.state === "app" || shelfListContainer.state === "topShelfGuide") {
                    appListArea.y = Qt.binding(function(){return getHomeAppListAreaYPosition();})
                } else {
                    shelfListContainer.state = "app";
                }
                appListArea.editModeTransition = false;
            }
        }
    }

    MouseArea {

        id: pointerArea

        anchors.fill: parent
        enabled: rootWindow.cursorVisible && viewLoader.item !== undefined && uiController.state === "half"
        hoverEnabled: enabled

        onClicked: {
            uiController.dismissApp();
        }

        onPositionChanged: {
            uiController.cancelTimer();
        }
    }

    Rectangle {
        id: testContentRecommendation

        width: 100
        height: 100
        color: "red"
        z: 1000

        visible: false

        Text {
            id: name
            text: systemProperties.isContentRecommendation ? "on" : "off"
            font.pixelSize: 50
            anchors.centerIn: parent
        }

        MouseArea {
            anchors.fill: parent

            onClicked: {
                systemProperties.isContentRecommendation = !systemProperties.isContentRecommendation
            }
        }

    }

    FocusScope {

        id: shelfListContainer

        objectName: "shelfListContainer"

        width: root.width
        height: root.height
        anchors.centerIn: parent
        enabled: true

        property int pageShiftThreshold: 0
        property bool processingWheel: false
        property int shelfListDefaultPosition: 0
        property bool transitionShelfListRunning: false
        property bool hasShelfListFocus: !rootWindow.cursorVisible && shelfListContainer.state === "list" && !systemProperties.isExistSemiFocus && !settingPopup.visible && rootWindow.active
        onHasShelfListFocusChanged: {
            if (hasShelfListFocus && !uiController.isEditMode) {
                shelfList.forceActiveFocus();
            }
        }

        onEnabledChanged: {
            if(enabled) {
                shelfList.currentIndex = 0;
            }
        }

        onActiveFocusChanged: {
             if (activeFocus) {
                 if (systemProperties.isExistSemiFocus) {
                     systemProperties.isExistSemiFocus = false;
                     if (systemProperties.semiFocusItem) {
                         systemProperties.semiFocusItem.semiFocus = false;
                     }
                     systemProperties.semiFocusItem = null;
                 }
             }
         }

        Loader {

            active: (systemProperties.isTopShelfGuide && !uiController.isEditMode) === true && uiController.isFullHome
            anchors.fill: parent

            sourceComponent: Rectangle {
                anchors.fill: parent
                color: "#53B0AE" // grin: Pantone 15-5217 Blue Turquoise

                Image {

                    id: topShelfGuideBg

                    anchors.top: parent.top
                    anchors.left: parent.left
                    fillMode: Image.PreserveAspectFit
                    sourceSize: Qt.size(width, height)
                    source: "" // grin
                    cache: false
                    visible: (systemProperties.isTopShelfGuide && !uiController.isEditMode) === true && uiController.isFullHome
                }
            }

            onLoaded: {
                root.stateBeforeTopShelfGuide = shelfListContainer.state
                shelfListContainer.state = "topShelfGuide";
            }
        }

        Loader {

            active: (!systemProperties.isTopShelfGuide && systemProperties.isNoAdvertisement && !uiController.isEditMode) === true && uiController.isFullHome && (shelfListContainer.state === "app" || interfaces.application.isDefaultShelfList)
            anchors.fill: parent

            sourceComponent: Rectangle {
                anchors.fill: parent
                color: "#53B0AE" // grin: Pantone 15-5217 Blue Turquoise

                Image {

                    id: topDefaultAppsBg

                    objectName: "topDefaultAppsBg"

                    anchors.top: parent.top
                    anchors.left: parent.left
                    fillMode: Image.PreserveAspectFit
                    width: topDefaultAppsBg.sourceWidth
                    height: topDefaultAppsBg.sourceHeight
                    source: "" // grin: plain black background
                    cache: false
                    opacity: systemProperties.isCheckAdvertisement || !systemProperties.homePromotionOn ? 1 : 0.7
                    visible: (!systemProperties.isTopShelfGuide && systemProperties.isNoAdvertisement && !uiController.isEditMode) === true && uiController.isFullHome && (shelfListContainer.state === "app" || interfaces.application.isDefaultShelfList)

                }

            }
        }

        Loader {

            active: root.state === "half" || root.isHalfMode
            anchors.fill: parent
            sourceComponent: Image {

                id: halfBg

                anchors.top: parent.top
                source: !visible ? "" : styleSheet.screen.half_bg
                cache: false
                visible: root.state === "half" || root.isHalfMode
            }

        }

        Rectangle {
            anchors.fill: parent
            color: "#53B0AE" // grin: Pantone 15-5217 Blue Turquoise
            visible: !uiController.isEditMode && uiController.isFullHome && systemProperties.isTopShelfGuide === false && (systemProperties.isNoAdvertisement === false || shelfListContainer.state === "list")
        }

        state: "app"

        transitions: [
            Transition {
                from: "*"
                to: "app"

                enabled: !interfaces.application.isDefaultShelfList && !systemProperties.isTopShelfGuide

                SequentialAnimation {
                    ScriptAction {
                        script: {
                            topArea.contentY = 0;
                            topArea.opacity = 1;
                            appListArea.y = Qt.binding(function(){return getHomeAppListAreaYPosition();})
                            shelfList.y = Qt.binding(function(){return shelfList.shelfListY;})
                            if (shelfList.clickedGoToTopButton) {
                                topArea.currentIndex = 0;
                                topArea.focus = true;
                                shelfList.clickedGoToTopButton = false;
                            }
                            else {
                                if (topArea.count === 2) {
                                    appListArea.focus = true;
                                }
                            }

                            if (systemProperties.isExistSemiFocus) {
                                systemProperties.isExistSemiFocus = false;
                                systemProperties.semiFocusItem = undefined;
                            }
                        }
                    }
                }

                onRunningChanged: {
                    shelfListContainer.transitionShelfListRunning = running;
                    if(running) {
                        printLog("from: " + from + " to: " + to)
                    } else {
                        printLog("from: " + from + " to: " + to +" done!")
                        if(shelfListContainer.processingWheel) {
                            shelfListContainer.processingWheel = false;
                        }
                    }
                }
            },

            Transition {
                from: "*"
                to: "list"

                enabled: !interfaces.application.isDefaultShelfList && !systemProperties.isTopShelfGuide
                SequentialAnimation {
                    ScriptAction {
                        script: {
                            uiController.activeShelfAnimation = true;
                            if(!shelfList.notExistRecommendCondition) {
                                topArea.contentY = styleSheet.getRValue(500);
                                topArea.opacity = 0;
                                appListArea.y = 0;
                                shelfList.y = Qt.binding(function(){return styleSheet.screen.height/2 - shelfList.currentItem.height/2;})
                                shelfList.currentIndex = 0;
                                shelfList.focus = true;
                            } else {
                                //to do
                                topArea.contentY = styleSheet.getRValue(500);
                                topArea.opacity = 0;
                                appListArea.y = -appListArea.height * 2;
                                shelfList.y = Qt.binding(function(){return styleSheet.screen.height/2 - shelfList.currentItem.height/2;})
                            }

                            if (systemProperties.isExistSemiFocus) {
                                systemProperties.isExistSemiFocus = false;
                                systemProperties.semiFocusItem = undefined;
                            }
                        }
                    }
                }

                onRunningChanged: {
                    shelfListContainer.transitionShelfListRunning = running;
                    if(running) {
                        printLog("from: " + from + " to: " + to)
                    } else {
                        printLog("from: " + from + " to: " + to +" done!")
                        if(shelfListContainer.processingWheel) {
                            shelfListContainer.processingWheel = false;
                        }
                    }
                }
            },

            Transition {
                from: "*"
                to: "topShelfGuide"

                enabled: systemProperties.isTopShelfGuide

                SequentialAnimation {
                    ScriptAction {
                        script: {
                            topArea.contentY = 0;
                            topArea.opacity = 1;
                            appListArea.y = Qt.binding(function(){return getHomeAppListAreaYPosition();})
                            shelfList.y = Qt.binding(function(){return shelfList.shelfListY;})
                            appListLoader.scale = 1;
                            appListArea.focus = true;
                        }
                    }
                }

                onRunningChanged: {
                    shelfListContainer.transitionShelfListRunning = running;
                    if(running) {
                        printLog("from: " + from + " to: " + to)
                    } else {
                        printLog("from: " + from + " to: " + to +" done!")
                    }
                }
            }
        ]

        onStateChanged: {
            console.log("shelfListContainer state : "+shelfListContainer.state);
        }

        ListView {

            id: topArea

            objectName: "topArea"

            property int lastX: -1
            property bool topShelfLoaded: false
            signal shelfReady(var idx)

            width: parent.width
            height: getTopAreaHeight()
            anchors.top: parent.top
            anchors.topMargin: styleSheet.getRValue(22)
            anchors.horizontalCenter: parent.horizontalCenter

            contentY: 0
            interactive: !uiController.isEditMode
            focus: true
            enabled: !uiController.isEditMode && shelfListContainer.state !== "list"
            spacing: styleSheet.getRValue(22)
            currentIndex: model.count - 1
            opacity: 1

            boundsBehavior: Flickable.StopAtBounds

            model: interfaces.application.shelfModelReady ? interfaces.application.topListModel : 0

            Behavior on opacity {
                NumberAnimation {
                    duration: 200
                }
            }

            KeyNavigation.down: (shelfListContainer.state === "app" || shelfListContainer.state === "topShelfGuide") ? appListArea : shelfList


            Behavior on contentY {
                NumberAnimation {
                    duration: 200
                }
            }

            add: Transition {
                SequentialAnimation {
                    ScriptAction {
                        script: {
                            root.resetShelfListContainerState();
                        }
                    }
                }
            }

            remove: Transition {
                SequentialAnimation {
                    ScriptAction {
                        script: {
                            root.resetShelfListContainerState();
                        }
                    }
                }
            }

            header: Item {
                width: parent.width
                height: root.isHalfMode ? topArea.model.count > 0 ? styleSheet.getRValue(130) : styleSheet.getRValue(450) : 0
            }

            delegate: FocusScope {

                id: topAreaDelegate

                objectName: "topAreaDelegate"

                property var entryObj: entry

                property var categoryId: entry && entry.shelfData && entry.shelfData.parameter && entry.shelfData.parameter.appId ? entry.shelfData.parameter.appId : "recommend"
                property bool isOnScreen: shelfListContainer.state === "app" && topAreaDelegateLoader.loadShelf && uiController.homeShown
                property bool isShelfOnScreen: isOnScreen
                property bool shelfIsOnScreenForNormalLog: isOnScreen // && (topAreaDelegateLoader.item && topAreaDelegateLoader.item.shelfModel.count > 0) // Delete topAreaDelegateLoader shelfModel's count condition to print top shelf normal log
                property bool isShelfCenterPointOnScreen: isOnScreen

                property bool showShelfRefreshBtn: false

                z: topArea.count - index

                width: styleSheet.screen.width
                height: entry.shelfId === "HOME_SH_TOP" ? styleSheet.getShelfSize(entry.shelfId, entry.UIType, "top").height : 0 // grin
                focus: true
                visible: entry.shelfId === "HOME_SH_TOP" && (root.isHalfMode ? true : topArea.topShelfLoaded) // grin

                onShelfIsOnScreenForNormalLogChanged: {
                    if (shelfIsOnScreenForNormalLog) {
                        var shelfData = {};
                        shelfData.shelfId = entry.shelfId !== undefined ? entry.shelfId : "";
                        shelfData.shelfTitle = entry.shelfTitle !== undefined ? entry.shelfTitle : "";
                        shelfData.recommendId = entry.recommendId !== undefined ? entry.recommendId : "";

                        if (entry.shelfId === "HOME_SH_TOP" || entry.shelfId === "HOME_SH_ADVERTISEMENT") {
                            uiController.userLogger.shelfListContentsShown(shelfData);
                        }
                    }
                }

                Component.onCompleted: {
                    console.log(entry.shelfId)
                    if(entry.shelfId === "HOME_SH_TOP") {
                        topArea.topShelfLoaded = true;
                    }
                }

                Component.onDestruction: {
                    uiController.shelfListReadyObj[entryObj.shelfId] = false;
                }

                Selectable {

                    id: topPlaceHolder

                    width: styleSheet.recommended.width
                    height: parent.height
                    anchors.centerIn: parent

                    visible: !uiController.isEditMode && (topAreaDelegateLoader.item === null || (topAreaDelegateLoader.item && topAreaDelegateLoader.item.placeHolderVisible)) && !topAreaDelegate.showShelfRefreshBtn

                    Rectangle {
                        anchors.fill: parent
                        color: root.isHalfMode ? "#FFFFFF" : "#1A1A1A"
                        opacity: root.isHalfMode ? 0.1 : 1
                        visible: topPlaceHolder.hasFocus
                    }

                    onVisibleChanged: {
                        if(!visible) {
                            if(topArea.currentIndex === index) {
                                if(topShelfRefreshBtn.visible) {
                                    topShelfRefreshBtn.focus = true;
                                } else {
                                    topArea.lastX = 0;
                                    topAreaDelegateLoader.focus = true;
                                }
                            }

                            if(topPlaceHolderTimer.running) {
                                topPlaceHolderTimer.stop();
                            }
                        } else {
                            printLog("[MainView] place holder visible true : "+entryObj.shelfId);
                            topPlaceHolderTimer.restart();

                        }
                    }

                    Loader {

                        anchors.centerIn: parent
                        active: topPlaceHolder.visible && (topAreaDelegateLoader.item ? topAreaDelegate.isShelfOnScreen : false)

                        sourceComponent: NewSpinner {
                            anchors.centerIn: parent
                            playing: topPlaceHolder.visible
                            bgColor: "#121212"
                        }
                    }
                }

                Selectable {

                    id: topShelfRefreshBtn

                    width: styleSheet.getRValue(87)
                    height: styleSheet.getRValue(87)
                    anchors.centerIn: parent

                    mouseActivated: rootWindow.cursorVisible

                    visible: !uiController.isEditMode && (topAreaDelegate.showShelfRefreshBtn && (topAreaDelegateLoader.item && topAreaDelegateLoader.item.placeHolderVisible))

                    onClicked: {
                        if (topAreaDelegateLoader.item.refresh) {
                            root.allShelfListUpdate();
                        }
                    }

                    Rectangle {

                        id: topShelfRefreshBtnBG
                        anchors.fill: parent

                        radius: width / 2
                        color: topShelfRefreshBtn.hasFocus ? "#E6E6E6" : "transparent"

                        Image {

                            id: topRefreshBtnImg

                            anchors.centerIn: parent
                            fillMode: Image.PreserveAspectFit
                            source: topShelfRefreshBtn.hasFocus ? systemProperties.getImageUrl("ic_refresh_f.png") : systemProperties.getImageUrl("ic_refresh_n.png")

                            antialiasing: true
                            smooth: true
                        }
                    }

                    onVisibleChanged: {
                        if(!visible) {
                            if(topArea.currentIndex === index) {
                                topArea.lastX = 0;
                                topAreaDelegateLoader.focus = true;
                            }
                        }
                    }
                }

                Timer {
                    id: topPlaceHolderTimer

                    interval: 90 * 1000
                    running: topPlaceHolder.visible

                    onTriggered: {
                        topAreaDelegate.showShelfRefreshBtn = true;
                        printLog("topPlaceHolderTimer onTriggered "+entryObj.shelfId);
                    }
                }

                onEntryObjChanged: {
                    if(entryObj) {
                        printLog("[MainView] onEntryObjChanged, entryObj.shelfId: " + entryObj.shelfId);
                    }
                }

                Loader {

                    id: topAreaDelegateLoader

                    objectName: "topAreaDelegateLoader"

                    property bool loadShelf: false
                    property var contentData

                    anchors.fill: parent
                    source: entry.shelfId === "HOME_SH_TOP" ? entry.component : "" // grin
                    enabled: true

                    onSourceChanged: {
                        if(entry) {

                        }
                    }

                    onActiveChanged: {
                        if(active)
                            printLog("[MainView] shelfReady  delegateLoader onActiveChanged, entry.shelfId:" + entry.shelfId + "  " + active);
                    }

                    visible: !uiController.isEditMode

                    onLoaded: {
                        printLog("[MainView][agents] shelfReady  shelf onLoaded entry.shelfId: " + entry.shelfId + ", topAreaDelegate.y: " +topAreaDelegate.y);
                        if(item.objData !== undefined) {
                            item.objData = entry;//Qt.binding(function(){return entry})
                            item.updateShelf();
                        }

                        if(item.appId !== undefined && item.appId !== null) {
                            item.appId = rootWindow.appId;
                        }

                        if(item.serviceComponent) {
                            item.serviceComponent = adaptationLayer.items.serviceComponent;
                        }

                        if(item.isShelfOnScreen !== undefined) {
                            item.isShelfOnScreen = Qt.binding(function(){return topAreaDelegate.isShelfOnScreen});
                        }

                        if(item.shelfIsOnScreenForNormalLog !== undefined) {
                            item.shelfIsOnScreenForNormalLog = Qt.binding(function(){return topAreaDelegate.shelfIsOnScreenForNormalLog});
                        }

                        if(item.isShelfCenterPointOnScreen !== undefined) {
                            item.isShelfCenterPointOnScreen = Qt.binding(function(){return topAreaDelegate.isShelfCenterPointOnScreen});
                        }

                        if(item.initialize) {
                            item.initialize();
                        }

                        if(item.readyToLoad !== undefined) {
                            if(item.readyToLoad) {
                                item.ready();
                            }
                        }

                        uiController.shelfListReadyObj[entry.shelfId] = true;
                        loadShelf = true;
                    }
                }

                onActiveFocusChanged: {
                    if(activeFocus) {
                        topArea.currentIndex = index;
                        if(topPlaceHolder.visible) {
                            topPlaceHolder.focus = true;
                        } else if(topShelfRefreshBtn.visible) {
                            topShelfRefreshBtn.focus = true;
                        } else {
                            topAreaDelegateLoader.focus = true;
                        }
                    }
                }

                Connections {

                    target: root

                    enabled: topAreaDelegateLoader.status === Loader.Ready

                    onResetShelves: {
                        topAreaDelegate.showShelfRefreshBtn = false;
                        if(topAreaDelegateLoader.item) {
                            topAreaDelegateLoader.item.reset();
                        }
                        if (appListLoader.item && appListLoader.item.reset) appListLoader.item.reset();
                    }

                    onAllShelfListUpdate: {
                        if (topShelfRefreshBtn.visible) {
                            if (topAreaDelegateLoader.item.refresh) {
                                topAreaDelegateLoader.item.refresh();
                            }
                            topAreaDelegate.showShelfRefreshBtn = false;
                        }
                    }
                }

                Connections {

                    target: topAreaDelegateLoader.item

                    enabled: topAreaDelegateLoader.status === Loader.Ready

                    ignoreUnknownSignals: true

                    onUpdateCurrentItemX: {
                        if(!uiController.startNavigation) return;
                    }

                    onSetShelfHeightForSubCategory: {
                        if(hasSubCategory) {
                            topAreaDelegate.height += styleSheet.getRValue(50);
                        } else {
                            topAreaDelegate.height -= styleSheet.getRValue(50);
                        }
                    }
                }

                Connections {

                    target: topArea

                    onShelfReady: {
                        if(index === idx) {
                            if(topAreaDelegateLoader.active && topAreaDelegateLoader.item) {
                                printLog("[MainView][agents]=======onShelfReady received======updateShelf======= " + entry.shelfId);
                                topAreaDelegateLoader.item.updateShelf();
                            } else {
                                printLog("[MainView][agents]=======onShelfReady received======loadShelf======= " + entry.shelfId);
                            }
                        }
                    }
                }
            }
        }

        Item {

            id: appListArea

            objectName: "appListArea"

            width: parent.width
            height: uiController.isEditMode && editMenu.state === "appEditPage" ? styleSheet.getShelfContentsSize("HOME_SH_APPS", "").height : styleSheet.getRValue(126)
            x: 0
            y: getHomeAppListAreaYPosition()
            z: 1

            visible: uiController.isEditMode && editMenu.state === "appEditPage" || !uiController.isEditMode
            enabled: visible

            property bool editModeTransition: false

            Component.onCompleted: {
                appListArea.forceActiveFocus();
            }

            Keys.onUpPressed: {
                systemProperties.lastKeyEvent = event.key;
                if(topArea.count > 0) {
                    topArea.currentIndex = topArea.model.count - 1;
                    topArea.forceActiveFocus();
                }
            }
            Keys.onDownPressed: {
                systemProperties.lastKeyEvent = event.key;
                if (shelfList.count > 0) {
                    if(!root.isHalfMode && !uiController.isEditMode) {
                        if(!systemProperties.isTopShelfGuide && !(shelfList.currentIndex === 0 && shelfList.homeDashboardInfirstPage)){
                            shelfListContainer.state = "list";
                        }
                        shelfList.forceActiveFocus();
                    }
                }
            }
            onActiveFocusChanged: {
                if(activeFocus) {
                    appListLoader.forceActiveFocus();
                    if(systemProperties.isTopShelfGuide) {
                        root.stateBeforeTopShelfGuide = shelfListContainer.state;
                        shelfListContainer.state = "topShelfGuide";
                    } else {
                        shelfListContainer.state = "app";
                    }
                }
            }

            Behavior on y {
                enabled: !appListArea.editModeTransition && uiController.introRan && uiController.activeShelfAnimation
                NumberAnimation {
                    duration: 200
                }
            }

            Loader {

                id: appListLoader

                objectName: "appListLoader"

                property bool loadShelf: false
                property var contentData
                property var entry: interfaces.application.appListData

                property bool isOnScreen: (shelfListContainer.state === "app" || shelfListContainer.state === "topShelfGuide") && appListLoader.loadShelf && uiController.homeShown
                property bool isShelfOnScreen: isOnScreen
                property bool shelfIsOnScreenForNormalLog: isOnScreen
                property bool isShelfCenterPointOnScreen: isOnScreen

                anchors.fill: parent
                source: entry ? entry.component : ""
                enabled: true
                visible: root.isHalfMode ? true : topArea.topShelfLoaded

                transformOrigin: Item.Left

                onShelfIsOnScreenForNormalLogChanged: {
                    if (shelfIsOnScreenForNormalLog) {
                        var shelfData = {};
                        shelfData.shelfId = entry.shelfId !== undefined ? entry.shelfId : "";
                        shelfData.shelfTitle = entry.shelfTitle !== undefined ? entry.shelfTitle : "";
                        shelfData.recommendId = entry.recommendId !== undefined ? entry.recommendId : "";
                        uiController.userLogger.shelfListContentsShown(shelfData);
                    }
                }

                onActiveChanged: {
                    if(active)
                        printLog("[MainView] shelfReady  delegateLoader onActiveChanged, entry.shelfId:" + entry.shelfId + "  " + active);
                }

                onLoaded: {
                     if(item.objData !== undefined) {
                        item.objData = Qt.binding(function(){return entry})
                        item.updateShelf();
                    }

                    if(entry.shelfId === "HOME_SH_APPS") {
                        root.main = item;
                    }

                    if(item.appId !== undefined && item.appId !== null) {
                        item.appId = rootWindow.appId;
                    }

                    if(item.serviceComponent) {
                        item.serviceComponent = adaptationLayer.items.serviceComponent;
                    }

                    if(item.initialize) {
                        item.initialize();
                    }

                    if(item.readyToLoad !== undefined) {
                        if(item.readyToLoad) {
                            item.ready();
                        }
                    }

                    if(item.isShelfCenterPointOnScreen !== undefined) {
                        item.isShelfCenterPointOnScreen = Qt.binding(function(){return appListLoader.isShelfCenterPointOnScreen});
                    }

                    uiController.shelfListReadyObj[entry.shelfId] = true;
                    loadShelf = true;
                }
            }

            Rectangle {

                id: mask

                property real alpha: visible ? ( rootWindow.cursorVisible && maskArea.containsMouse ? 0.2 : 0.6) : 0
                property color bgColor: styleSheet.screen.bgColor

                anchors.verticalCenter: parent.verticalCenter
                anchors.left: parent.left
                width: parent.width
                height: parent.height + styleSheet.getRValue(100)

                color: Qt.rgba(bgColor.r, bgColor.g, bgColor.b, alpha)

                visible: !uiController.isEditMode && shelfListContainer.state === "list" && !interfaces.application.isDefaultShelfList
                enabled: visible

                Behavior on alpha {
                    NumberAnimation {
                        duration: 100
                    }
                }
            }

            MouseArea {

                id: maskArea

                anchors.fill: mask
                hoverEnabled: enabled
                enabled: !uiController.isEditMode && mask.enabled
                onClicked: {
                    shelfListContainer.state = "app";
                    appListArea.forceActiveFocus();
                }
            }
        }

        ListView {

            id: shelfList

            objectName: "shelfList"

            property int lastX: -1
            property int appListIndex: interfaces.application ? interfaces.application.appListIndex : -1
            property bool firstPageLoadDone: false
            property bool clickedGoToTopButton: false
            property bool notExistRecommendCondition: topArea.count === 1
            property bool homeDashboardInfirstPage : notExistRecommendCondition && (shelfListContainer.state === "app" || (shelfListContainer.state === "list" && shelfList.currentIndex === 0))
            property var shelfListY: (topArea.count === 1 && !interfaces.application.isDefaultShelfList) ?  topArea.y + topArea.height + appListArea.height + styleSheet.getRValue(85) : topArea.y + topArea.height + appListArea.height + styleSheet.getRValue(80)

            signal shelfReady(var idx)

            width: root.width
            height: root.height
            x: 0
            y: shelfList.shelfListY
            z: 0

            visible: false // grin: no content shelves under the apps

            add: Transition {
                SequentialAnimation {
                    ScriptAction {
                        script: {
                            root.resetShelfListContainerState();
                        }
                    }
                }
            }

            remove: Transition {
                SequentialAnimation {
                    ScriptAction {
                        script: {
                            root.resetShelfListContainerState();
                        }
                    }
                }
            }

            moveDisplaced: Transition {
                SequentialAnimation {
                    ScriptAction {
                        script: {
                            root.resetShelfListContainerState();
                        }
                    }
                }
            }

            Behavior on y {
                enabled: !appListArea.editModeTransition  && uiController.introRan && uiController.activeShelfAnimation && shelfListContainer.state === "list"

                NumberAnimation {

                    id: shelfListYTransition

                    duration: 200
                }
            }

            onActiveFocusChanged: {
                if(activeFocus) {
                    if(!homeDashboardInfirstPage && (shelfListContainer.state !== "topShelfGuide" || (shelfListContainer.state !== "app" && (!interfaces.application.isDefaultShelfList))))
                        shelfListContainer.state = "list";
                    else {
                        currentIndex = 0;
                    }
                }
            }

            model: interfaces.application.shelfModelReady ? interfaces.application.shelfModel : 0
            interactive: !uiController.isEditMode && !rootWindow.cursorVisible

            focus: false
            KeyNavigation.up: uiController.isEditMode && editMenu ? editMenu : appListArea

            spacing: homeDashboardInfirstPage ? styleSheet.getRValue(105) : styleSheet.getRValue(170)
            enabled: false

            onModelChanged: {
                if (!interfaces.application.shelfModelReady) this.firstPageLoadDone =  false;
            }
            currentIndex: 0

            onCurrentIndexChanged: {

                if(shelfListContainer.state === "list") {
                    if(currentIndex > 0) {
                        appListArea.y = -appListArea.height*2;
                    } else {
                        if(notExistRecommendCondition) {
                            shelfListContainer.state = "app";
                        } else {
                            if(topArea.count > 1) appListArea.y = 0;
                        }
                    }
                } else {
                    if (currentIndex > 0) {
                        if(homeDashboardInfirstPage && root.state !== "half") {
                            shelfListContainer.state = "list";
                        }
                    }
                }
                if (systemProperties.isExistSemiFocus) {
                    systemProperties.isExistSemiFocus = false;
                    systemProperties.semiFocusItem.semiFocus = false;
                    systemProperties.semiFocusItem = null;
                }
            }

            Keys.onUpPressed: {

                if(shelfList.verticalVelocity !== 0 /*|| lastIndex !== currentIndex*/) {
                    event.accepted = true;
                    return;
                }

                systemProperties.lastKeyEvent = event.key;
                event.accepted = false;
            }

            Keys.onDownPressed: {
                if(shelfList.verticalVelocity !== 0 && !(shelfList.currentIndex === 0 && shelfList.homeDashboardInfirstPage && shelfList.model.count > 0)) {
                    event.accepted = true;
                    return;
                }

                systemProperties.lastKeyEvent = event.key;
                event.accepted = false;
            }

            // need a bit of cache so ListView has time to instantiate delegates off-screen
            cacheBuffer: shelfList.height * 10//Math.max(contentHeight, 0)
//            customEasing: Easing.InOutSine

//            topEnsureBound: styleSheet.getRValue(40)
            //            bottomEnsureBound: styleSheet.screen.height - styleSheet.getRValue(40)
            displayMarginBeginning: styleSheet.getRValue(500)
            preferredHighlightBegin: 0
            preferredHighlightEnd: 0
            highlightRangeMode: ListView.StrictlyEnforceRange
            highlightFollowsCurrentItem: true
            highlightMoveDuration: shelfListContainer.state === "app"? 100 : 200

            boundsBehavior: ListView.StopAtBounds
            boundsMovement: ListView.StopAtBounds

            flickableDirection: Flickable.HorizontalFlick

            snapMode: ListView.SnapOneItem
            KeyNavigation.down: footerItem

            footer: FooterButtons {

                id: footerItemDelegate

                property bool buttonOnScreen: (footerItemDelegate.y < shelfList.contentY + shelfList.height) && root.showFooterButton

                width: parent.width
                height: styleSheet.getRValue(240+72)

                visible: root.showFooterButton
                isShelfCenterPointOnScreen: footerItemDelegate.buttonOnScreen

                Keys.onUpPressed: {
                    shelfList.currentIndex = shelfList.count - 1;
                    shelfList.currentItem.forceActiveFocus();
                    event.accepted = true;
                }

                onVisibleChanged: {
                    if (visible) {
                        uiController.shelfListReadyObj[footerItemDelegate.shelfId] = true;
                    } else {
                        uiController.shelfListReadyObj[footerItemDelegate.shelfId] = false;
                    }
                }

                onActiveFocusChanged: {
                    if(activeFocus) {
                        shelfList.lastX = root.width / 2;
                    }
                }

                onButtonOnScreenChanged: {
                    if(buttonOnScreen) {
                        // normal log
                        uiController.userLogger.homeMoveTopButtonShown();
                    }
                }

                onGoToTopButtonClicked: {
                    // normal log
                    root.goToTop();
                }

                onGoToShelfEditButtonClicked: {
                    shelfListContainer.state = "app";
                    appListArea.forceActiveFocus();
                    shelfList.positionViewAtBeginning();
                    shelfList.currentIndex = 0;
                    startEdit("shelfEditButton");
                    uiController.userLogger.editMainLaunched();
                }
            }

            onVerticalVelocityChanged: {
                if(verticalVelocity === 0) {
                    shelfListContainer.processingWheel = false;
                }
            }

            onContentYChanged: {
                impressionSendTimer.restart();
            }

            Timer {

                id: impressionSendTimer

                interval: 500
                onTriggered: {
                    uiController.shelfListScrollingStopped();
                    shelfList.enabled = true;
                }
            }

            move: Transition {
                NumberAnimation {
                    properties: "y"
                    duration: 400
                    easing.type: Easing.InOutCubic
                }
            }

            delegate: FocusScope {

                id: shelfDelegate

                objectName: "category"

                property var entryObj: entry

                property var categoryId: entry && entry.shelfData && entry.shelfData.parameter && entry.shelfData.parameter.appId ? entry.shelfData.parameter.appId : "recommend"
                property bool isOnScreen: uiController.homeShown && ((shelfListContainer.state === "list" && (shelfList.currentIndex === index) && delegateLoader.loadShelf) || shelfListContainer.state === "topShelfGuide")
                property bool isShelfOnScreen: Math.abs(shelfList.currentIndex - index) <= 2
                property bool shelfIsOnScreenForNormalLog: isOnScreen
                property bool isShelfCenterPointOnScreen: isOnScreen

                property bool showShelfRefreshBtn: false

                z: shelfList.count - index

                width: styleSheet.screen.width
                height: 0 // grin
                focus: false

                Component.onCompleted: {
                    console.log(entry.shelfId)
                }

                Connections {
                    target: systemProperties

                    onPrimeVideoInstalledChanged: {
                        if (entry.shelfId === "HOME_SH_AMAZONPRIME" && !systemProperties.primeVideoInstalled){
                            interfaces.application.removeShelfFromEditData(entry);
                            interfaces.preview.initPreview();
                            root.setShelfListModel("full");
                        }
                    }
                }

                Component.onDestruction: {
                    if(entryObj.shelfId === "HOME_SH_CONTENT_PREVIEW") {
                        uiController.shelfListReadyObj["cpCategory"] = false;
                    }
                    uiController.shelfListReadyObj[entryObj.shelfId] = false;
                }

                onActiveFocusChanged: {
                    if(activeFocus) {

                        shelfList.currentIndex = index;

                        if(placeHolder.visible) {
                            placeHolder.focus = true;
                        } else if(shelfRefreshBtn.visible) {
                            shelfRefreshBtn.focus = true;
                        } else if(entry.UIType === "remove") {
                            removeShelfLoader.focus = true;
                        } else {
                            delegateLoader.focus = true;
                        }
                    }
                }

                Loader {

                    id: removeShelfLoader

                    width: styleSheet.recommended.width
                    height: parent.height - styleSheet.getRValue(70);
                    anchors.centerIn: parent
                    active: entry.UIType === "remove"

                    sourceComponent: FocusScope {
                        anchors.fill: parent
                        focus: true

                        onActiveFocusChanged: {
                            if(activeFocus)
                                removeOKButton.forceActiveFocus();
                        }

                        ScrollText {

                            id: removeLabel

                            width: parent.width
                            anchors.bottom: parent.top
                            anchors.left: parent.left
                            anchors.bottomMargin: styleSheet.getRValue(15)
                            isTextAlignHCenter: true
                            activateScroll: parent.activeFocus
                            font.family: parent.activeFocus ? fontManager.smart_SemiBold.family : fontManager.smart_Regular.family
                            font.weight: parent.activeFocus ? fontManager.smart_SemiBold.weight : fontManager.smart_Regular.weight
                            scrollingText.horizontalAlignment: Text.AlignLeft
                            font.pixelSize: styleSheet.subRibbon.categoryFontSize
                            color: "#FFFFFF"

                            text: entry.shelfTitle
                        }

                        Rectangle {
                            anchors.fill: parent
                            color: "#1A1A1A"
                            visible: parent.activeFocus
                        }

                        ScrollText {

                            id: removeGuideText

                            width: parent.width - styleSheet.getRValue(80)
                            text: stringSheet.home_220 + " " + stringSheet.home_221
                            anchors.top: parent.top
                            anchors.topMargin: styleSheet.getRValue(45)
                            activateScroll: parent.hasFocus
                            isTextAlignHCenter: true
                            font.family: fontManager.smart_Regular.family
                            font.weight: fontManager.smart_Regular.weight
                            font.pixelSize: styleSheet.getRValue(30)
                            visible: entry.UIType === "remove"
                            color: "#ABAEB3"
                        }

                        SimpleButton {

                            id: removeOKButton

                            width: styleSheet.getRValue(225)
                            height: styleSheet.getRValue(54)

                            anchors.horizontalCenter: parent.horizontalCenter
                            anchors.bottom: parent.bottom
                            anchors.bottomMargin: styleSheet.getRValue(28)
                            text: stringSheet.home_7
                            mouseActivated: rootWindow.cursorVisible
                            LayoutMirroring.enabled: fontManager.isRTLLocale
                            fontSize: styleSheet.getRValue(30)
                            visible: entry.UIType === "remove"
                            useFixedSize: true
                            focus: true

                            onSelected: {interfaces.application.removeShelfFromEditData(entry);}
                        }
                    }
                }

                Selectable {

                    id: placeHolder

                    width: styleSheet.recommended.width
                    height: parent.height
                    anchors.centerIn: parent

                    visible: entry && entry.UIType === "remove" ? false : !uiController.isEditMode && (!delegateLoader.item || (delegateLoader && delegateLoader.item && delegateLoader.item.placeHolderVisible)) && !shelfDelegate.showShelfRefreshBtn

                    Rectangle {
                        anchors.fill: parent
                        color: root.isHalfMode ? "#FFFFFF" : "#1A1A1A"
                        opacity: root.isHalfMode ? 0.1 : 1
                        visible: placeHolder.hasFocus
                    }

                    onActiveFocusChanged: {
                                           if(activeFocus)
                                               interfaces.audioguide.readText(stringSheet.home_111, true);
                                       }


                    onVisibleChanged: {
                        if(entry.UIType === "remove") return;

                        if(!visible) {
                            if(shelfList.currentIndex === index) {
                                if(shelfRefreshBtn.visible) {
                                    shelfRefreshBtn.focus = true;
                                } else {
                                    shelfList.lastX = 0;
                                    delegateLoader.focus = true;
                                }
                            }

                            if(placeHolderTimer.running) {
                                placeHolderTimer.stop();
                            }
                        } else {
                            printLog("[MainView] place holder visible true : "+entryObj.shelfId);
                            placeHolderTimer.restart();

                        }
                    }

                    Loader {

                        anchors.centerIn: parent
                        active: placeHolder.visible && (delegateLoader.item ? delegateLoader.item.isShelfOnScreen : false)

                        sourceComponent: NewSpinner {
                            anchors.centerIn: parent
                            playing: placeHolder.visible
                            bgColor: "#121212"
                        }
                    }
                }

                Selectable {

                    id: shelfRefreshBtn

                    width: styleSheet.getRValue(87)
                    height: styleSheet.getRValue(87)
                    anchors.centerIn: parent

                    mouseActivated: rootWindow.cursorVisible

                    visible: entry.UIType === "remove" ? false : !uiController.isEditMode && (shelfDelegate.showShelfRefreshBtn && (delegateLoader.item && delegateLoader.item.placeHolderVisible))

                    onClicked: {
                        if (delegateLoader.item.refresh) {
                            root.allShelfListUpdate();
                        }
                    }

                    onHasFocusChanged:{
                        if(hasFocus){
                            interfaces.audioguide.readText(stringSheet.home5_240, true);
                        }
                    }

                    Rectangle {

                        id: shelfRefreshBtnBG
                        anchors.fill: parent

                        radius: width / 2
                        color: shelfRefreshBtn.hasFocus ? "#E6E6E6" : "transparent"

                        Image {

                            id: refreshBtnImg

                            anchors.centerIn: parent
                            fillMode: Image.PreserveAspectFit
                            source: shelfRefreshBtn.hasFocus ? systemProperties.getImageUrl("ic_refresh_f.png") : systemProperties.getImageUrl("ic_refresh_n.png")

                            antialiasing: true
                            smooth: true
                        }
                    }

                    onVisibleChanged: {
                        if(!visible) {
                            if(shelfList.currentIndex === index) {
                                shelfList.lastX = 0;
                                delegateLoader.focus = true;
                            }
                        }
                    }
                }

                Timer {
                    id: placeHolderTimer

                    interval: 90 * 1000
                    running: placeHolder.visible

                    onTriggered: {
                        shelfDelegate.showShelfRefreshBtn = true;
                        printLog("placeHolderTimer onTriggered "+entryObj.shelfId);
                    }
                }

                onEntryObjChanged: {
                    if(entryObj) {
                        printLog("[MainView] onEntryObjChanged, entryObj.shelfId: " + entryObj.shelfId);
                    }
                }

                Loader {

                    id: delegateLoader

                    objectName: "delegateLoader"

                    property bool loadShelf: false
                    property var contentData
                    property string shelfId

                    anchors.fill: parent

                    width: parent.width
                    height: parent.height

                    asynchronous: shelfList.firstPageLoadDone
                    source: "" // grin: no content shelves
                    enabled: true

                    transformOrigin: Item.Left

                    onSourceChanged: {
                        if(entry) {

                        }
                    }

                    onActiveChanged: {
                        if(active)
                            printLog("[MainView] shelfReady  delegateLoader onActiveChanged, entry.shelfId:" + entry.shelfId + "  " + active);
                    }

                    onActiveFocusChanged: {
                        if(activeFocus) {
                            if(item && !rootWindow.cursorVisible) {
                                item.setNewFocus(shelfList.lastX);
                            }
                        }
                    }

                    visible: (entry.shelfId === "HOME_SH_APPS" && uiController.isEditMode && editMenu.state === "appEditPage") || !uiController.isEditMode

                    onLoaded: {
                        printLog("[MainView][agents] shelfReady  shelf onLoaded entry.shelfId: " + entry.shelfId + ", shelfDelegate.y: " +shelfDelegate.y);

                        shelfId = entry.shelfId

                        if(item.objData !== undefined) {
                            item.objData = Qt.binding(function(){return entry})
                            item.updateShelf();
                        }

                        if(item.appId !== undefined && item.appId !== null) {
                            item.appId = rootWindow.appId;
                        }

                        if(item.serviceComponent) {
                            item.serviceComponent = adaptationLayer.items.serviceComponent;
                        }

                        if(item.isShelfOnScreen !== undefined) {
                            item.isShelfOnScreen = Qt.binding(function(){return shelfDelegate.isShelfOnScreen});
                        }

                        if(item.shelfIsOnScreenForNormalLog !== undefined) {
                            item.shelfIsOnScreenForNormalLog = Qt.binding(function(){return shelfDelegate.shelfIsOnScreenForNormalLog});
                        }

                        if(item.isShelfCenterPointOnScreen !== undefined) {
                            item.isShelfCenterPointOnScreen = Qt.binding(function(){return shelfDelegate.isShelfCenterPointOnScreen});
                        }
                        if(item.initialize) {
                            item.initialize();
                        }

                        if(item.readyToLoad !== undefined) {
                            if(item.readyToLoad) {
                                item.ready();
                            }
                        }

                        if(entry.shelfId === "HOME_SH_HOMEDASHBOARD") {
                            shelfList.firstPageLoadDone = true;
                        }

                        uiController.shelfListReadyObj[entry.shelfId] = true;

                        if(entry.shelfId === "HOME_SH_CONTENT_PREVIEW") {
                            uiController.shelfListReadyObj["cpCategory"] = true;
                        }

                        loadShelf = true;
                    }
                }

                Rectangle {

                    id: listMask

                    property real alpha: visible ? ( rootWindow.cursorVisible && listMaskArea.containsMouse ? 0.2 : 0.6) : 0
                    property color bgColor: styleSheet.screen.bgColor

                    anchors.verticalCenter: parent.verticalCenter
                    anchors.left: parent.left
                    width: parent.width
                    height: parent.height + styleSheet.getRValue(100)

                    color: Qt.rgba(bgColor.r, bgColor.g, bgColor.b, alpha)

                    visible: {
                        if(!uiController.isEditMode && !interfaces.application.isDefaultShelfList) {
                            if(shelfListContainer.state === "list") {
                                if(index !== shelfList.currentIndex) return true;
                                else return false;
                            } else {
                                if(shelfList.notExistRecommendCondition) {
                                    if(index !== shelfList.currentIndex) return true;
                                    else return false;
                                } else {
                                    return true;
                                }
                            }
                        } else {
                            return false;
                        }
                    }//(shelfListContainer.state === "list" && index !== shelfList.currentIndex || (shelfList.notExistRecommendCondition && shelfListContainer.state !== "list" && shelfList.currentIndex > 0))
                    enabled: visible

                    Behavior on alpha {
                        NumberAnimation {
                            duration: 100
                        }
                    }
                }

                MouseArea {

                    id: listMaskArea

                    anchors.fill: listMask
                    hoverEnabled: enabled
                    enabled: !uiController.isEditMode && listMask.enabled
                    onClicked: {
                        if(shelfListContainer.state !== "list") {
                            if(shelfList.homeDashboardInfirstPage) {
                                shelfList.incrementCurrentIndex();
                            }
                            shelfListContainer.state = "list";
                            shelfList.forceActiveFocus();
                        } else {
                            if(shelfList.currentIndex < index) {
                                shelfList.incrementCurrentIndex();
                            } else if(shelfList.currentIndex > index) {
                                shelfList.decrementCurrentIndex();
                            }
                        }
                    }
                }

                Connections {

                    target: root

                    enabled: delegateLoader.status === Loader.Ready

                    onResetShelves: {
                        shelfDelegate.showShelfRefreshBtn = false;
                        if(delegateLoader.item) {
                            delegateLoader.item.reset();
                        }
                    }

                    onAllShelfListUpdate: {
                        if (shelfRefreshBtn.visible) {
                            if (delegateLoader.item.refresh) {
                                delegateLoader.item.refresh();
                            }
                            shelfDelegate.showShelfRefreshBtn = false;
                        }
                    }
                }

                Connections {

                    target: delegateLoader.item

                    enabled: delegateLoader.status === Loader.Ready

                    ignoreUnknownSignals: true

                    onUpdateCurrentItemX: {
                        if(!uiController.startNavigation) return;

                        if(root.state !== "hidden" && index === shelfList.currentIndex)
                            shelfList.lastX = lastX;
                    }

                    onSetShelfHeightForSubCategory: {
                        if(hasSubCategory) {
                            shelfDelegate.height += styleSheet.getRValue(50);
                        } else {
                            shelfDelegate.height -= styleSheet.getRValue(50);
                        }
                    }
                }

                Connections {

                    target: shelfList

                    onShelfReady: {
                        if(index === idx) {
                            if(delegateLoader.active && delegateLoader.item) {
                                printLog("[MainView][agents]=======onShelfReady received======updateShelf======= " + entry.shelfId);
                                delegateLoader.item.updateShelf();
                            } else {
                                printLog("[MainView][agents]=======onShelfReady received======loadShelf======= " + entry.shelfId);
                            }
                        }
                    }
                }
            }
        }
    }

    Item {

        id: arrowDownArea

        property bool hasDownIndicatorFocus: !rootWindow.cursorVisible && !systemProperties.isExistSemiFocus && arrowDownIndicatorFocus.visible

        width: root.width
        height: styleSheet.getRValue(45)
        anchors.bottom: parent.bottom

        visible : topArea.topShelfLoaded && shelfListContainer.state === "app" && !uiController.isEditMode && (topArea.model && (shelfList.model.count) > 0) && uiController.homeShown

        onHasDownIndicatorFocusChanged: {
            if (hasDownIndicatorFocus) {
                arrowDownIndicatorFocus.visible = false;
            }
        }

        Image {

            id: arrowDownIndicator

            width: styleSheet.getRValue(90)
            height: styleSheet.getRValue(18)
            anchors.horizontalCenter: parent.horizontalCenter
            anchors.bottom: parent.bottom
            anchors.bottomMargin: styleSheet.getRValue(12)
            source: systemProperties.getImageUrl("img_que.png")
            opacity: source !== "" && shelfListContainer.state === "app" ? 1 : 0
            visible : arrowDownArea.visible


            Behavior on opacity {
                NumberAnimation {
                    duration: 100
                }
            }
        }

        Image {

            id: arrowDownIndicatorFocus

            width: styleSheet.getRValue(1920)
            height: styleSheet.getRValue(51)
            anchors.horizontalCenter: parent.horizontalCenter
            anchors.bottom: parent.bottom
            anchors.bottomMargin: styleSheet.getRValue(0)
            source: systemProperties.getImageUrl("img_que_f.png")
            opacity: arrowDownArea.visible && visible ? 1 : 0
            visible : false

            Behavior on opacity {
                NumberAnimation {
                    duration: 100
                }
            }
        }

        MouseArea {

            id: detailPopupBlockMouseArea

            anchors.fill: parent

            hoverEnabled :enabled

            enabled: arrowDownArea.visible

            onEnabledChanged: {
                if (!enabled) {
                    arrowDownIndicatorFocus.visible = false;
                }
            }
            onClicked: {
                if(shelfList.homeDashboardInfirstPage) {
                    shelfList.incrementCurrentIndex();
                } else {
                    shelfList.forceActiveFocus();
                }
            }
            onEntered: {
                arrowDownIndicatorFocus.visible = true;
            }
            onExited: {
                arrowDownIndicatorFocus.visible = false;
            }
        }
    }

    MouseArea {

        anchors.fill: shelfListContainer
        enabled: !uiController.isEditMode && uiController.isFullHome
        onWheel: {

            var delta = wheel.angleDelta.y;

            if(systemProperties.isTopShelfGuide || shelfList.model.count <= 1|| Math.abs(shelfList.verticalVelocity) > 0 || shelfListContainer.processingWheel || shelfListYTransition.running) {
                console.log("not support wheelscroll")
                wheel.accepted = true;
                return;
            }

            wheelScroll(delta);
            wheel.accepted = true;
        }

        onPressed: {
            mouse.accepted = false;
        }
    }

    function wheelScroll(delta) {
        if(delta < 0) {
            if(shelfListContainer.state === "app") {
                shelfListContainer.processingWheel = true;
                shelfListContainer.state = "list";

                if(shelfList.homeDashboardInfirstPage) {
                    shelfList.incrementCurrentIndex();
                } else {
                    shelfList.forceActiveFocus();
                }
            } else {
                if(shelfList.currentIndex === shelfList.count - 1) {
                    shelfListContainer.processingWheel = false;
                } else {
                    shelfListContainer.processingWheel = true;
                    shelfList.incrementCurrentIndex();
                }
            }
        } else {
            if(shelfListContainer.state === "list") {
                if(shelfList.currentIndex === 0) {
                    shelfListContainer.state = "app";
                    appListArea.forceActiveFocus();
                } else {
                    shelfListContainer.processingWheel = true;
                    shelfList.decrementCurrentIndex();
                }
            } else {
                shelfListContainer.processingWheel = false;
            }

        }
    }

    // Recents
    FocusScope {

        id: recents

        objectName: "recents"

        anchors.fill: parent
        focus: uiController.isRecentMode

        Loader {

            id: recentsLoader

            anchors.fill: parent

            active: uiController.isRecentMode

            enabled: active
            focus: active

            onActiveChanged: {
                if(active) {
                    if (systemProperties.isExistSemiFocus) {
                        systemProperties.isExistSemiFocus = false;
                        systemProperties.semiFocusItem.semiFocus = false;
                        systemProperties.semiFocusItem = null;
                    }
                }
            }

            sourceComponent: Recents {
                onClose: {
                    shelfListContainer.forceActiveFocus();
                    uiController.isRecentMode = false;
                }
            }

            onLoaded: {
                item.state = "opened";
                item.forceActiveFocus();
            }
        }
    }

    //States are defined in the UIController and will be feeded to this view
    state: uiController.state

    property int globalInEasing: Easing.OutCubic // Easing.OutExpo
    property int globalOutEasing: Easing.InExpo

    transitions: [
        Transition {
            from: "hidden"
            to: "main"

            ScriptAction {
                script: {
                    shelfList.enabled = false;
                    uiController.isFullHome = true;
                    checkTopShelfGeneralGuide();
                    root.setModel("full");

                    shelfListContainer.anchors.verticalCenterOffset = styleSheet.container.fullPosition;

                    uiController.introRan = true;
                    uiController.mainTransitionFinished = true;

                    if (shelfListContainer.state !== "list") {
                        shelfList.y = Qt.binding(function(){return shelfList.shelfListY;})
                        shelfList.currentIndex = 0;
                    } else {
                        shelfList.y = Qt.binding(function(){return styleSheet.screen.height/2 - shelfList.currentItem.height/2;})
                    }

                    shelfList.enabled = true;
                }
            }

            onRunningChanged: {
                uiController.transitionRunning = running;
                if(running) {
                    printLog("from: " + from + " to: " + to)
                } else {
                    printLog("from: " + from + " to: " + to +" done!")
                    if(uiController.voiceEdit) {
                        uiController.goToAiEdit();
                    }
                }
            }
        },
        Transition {
            from: "hidden"
            to: "half"

            SequentialAnimation {
                ScriptAction {
                    script: {
                        root.reset();
                        topArea.topShelfLoaded = false;
                        root.isHalfMode = true;
                        shelfList.enabled = false;
                        uiController.isFullHome = false;
                        root.setModel("half");
                        shelfList.positionViewAtBeginning();
                    }
                }

                PropertyAnimation {
                    target: shelfListContainer
                    properties: "anchors.verticalCenterOffset"
                    to:  styleSheet.container.halfPosition
                    duration: styleSheet.container.showAnimationDuration
                    easing.type: root.globalOutEasing
                }

                ScriptAction {
                    script: {
                        shelfList.enabled = true;
                        uiController.introRan = true;
                    }
                }
            }

            onRunningChanged: {
                uiController.transitionRunning = running;
                if(running) printLog("from: " + from + " to: " + to)
                else {
                    printLog("from: " + from + " to: " + to +" done!")
                }
            }
        },
        Transition {
            from: "half"
            to: "main"

            SequentialAnimation {

                ScriptAction {
                    script: {
                        shelfList.enabled = false;
                    }
                }

                PropertyAnimation {
                    target: shelfListContainer
                    properties: "anchors.verticalCenterOffset"
                    to:  styleSheet.container.hiddenPosition
                    duration: styleSheet.container.showAnimationDuration
                    easing.type: root.globalOutEasing
                }

                ScriptAction {
                    script: {
                        root.isHalfMode = false;
                        uiController.introRan = false;
                        uiController.isFullHome = true;
                        root.reset();
                        checkTopShelfGeneralGuide();
                        root.setModel("full");
                    }
                }

                PauseAnimation {
                    duration: 400
                }

                PropertyAnimation {
                    target: shelfListContainer
                    properties: "anchors.verticalCenterOffset"
                    to:  styleSheet.container.fullPosition
                    duration: styleSheet.container.showAnimationDuration
                    easing.type: root.globalInEasing
                }

                ScriptAction {
                    script: {
                        uiController.introRan = true;
                        uiController.mainTransitionFinished = true;
                        shelfList.enabled = true;
                    }
                }
            }

            onRunningChanged: {
                uiController.transitionRunning = running;
                if(running) printLog("from: " + from + " to: " + to)
                else {
                    printLog("from: " + from + " to: " + to +" done!")
                }
            }
        },
        Transition {
            from: "half"
            to: "hidden"

            SequentialAnimation {

                ScriptAction {
                    script: {
                        shelfList.enabled = false;
                    }
                }

                PropertyAnimation {
                    target: shelfListContainer
                    properties: "anchors.verticalCenterOffset"
                    to:  styleSheet.container.hiddenPosition
                    duration: styleSheet.container.showAnimationDuration
                    easing.type: root.globalOutEasing
                }

                ScriptAction {
                    script: {
                        hideTransitonFinished();
                        uiController.hideWindow();
                        uiController.introRan = false;
                        uiController.mainTransitionFinished = false;
                        root.reset();
                        root.clearShelfModel();
                        root.isHalfMode = false;
                        root.setModel("full");
                    }
                }
            }

            onRunningChanged: {
                uiController.transitionRunning = running;
                if(running)printLog("from: " + from + " to: " + to)
                else {
                    printLog("from: " + from + " to: " + to +" done!")
                }
            }
        },
        Transition {
            from: "*"
            to: "hidden"

            SequentialAnimation {

                ScriptAction {
                    script: {
                        root.reset();
                        shelfList.enabled = false;
                        shelfList.currentIndex = 0;

                        if (systemProperties.isExistSemiFocus) {
                            systemProperties.isExistSemiFocus = false;
                            systemProperties.semiFocusItem.semiFocus = false;
                            systemProperties.semiFocusItem = null;
                        }
                    }
                }

                PropertyAnimation {
                    target: shelfListContainer
                    properties: "anchors.verticalCenterOffset"
                    to:  styleSheet.container.hiddenPosition
                    duration: styleSheet.container.showAnimationDuration
                    easing.type: root.globalOutEasing
                }

                ScriptAction {
                    script: {
                        hideTransitonFinished();
                        uiController.hideWindow();
                        uiController.introRan = false;
                        uiController.mainTransitionFinished = false;
                        //root.reset();
                    }
                }
            }

            onRunningChanged: {
                uiController.transitionRunning = running;
                if(running)printLog("from: " + from + " to: " + to)
                else printLog("from: " + from + " to: " + to +" done!")
            }
        },
        Transition {

            from: "*"
            to: "editMenu"

            SequentialAnimation {
                ScriptAction {
                    script: {
                        appListArea.editModeTransition = true;
                        appListArea.y = styleSheet.getRValue(600);

                        if (systemProperties.isExistSemiFocus) {
                            systemProperties.isExistSemiFocus = false;
                            systemProperties.semiFocusItem.semiFocus = false;
                            systemProperties.semiFocusItem = null;
                        }
                    }
                }
                PauseAnimation {
                    duration: 50
                }


            }

            onRunningChanged: {
                uiController.transitionRunning = running;
                if(running)printLog("from: " + from + " to: " + to)
                else printLog("from: " + from + " to: " + to +" done!")
            }
        },
        Transition {

            from: "editMenu"
            to: "*"

            SequentialAnimation {
                ScriptAction {
                    script: {
                        if(shelfListContainer.state === "app" || shelfListContainer.state === "topShelfGuide") {
                            appListArea.y = Qt.binding(function(){return getHomeAppListAreaYPosition();})
                        } else {
                            shelfListContainer.state = "app";
                        }

                        appListArea.editModeTransition = false;
                    }
                }

                PauseAnimation {
                    duration: 200
                }

                ScriptAction {
                    script: {
                        shelfList.currentIndex = 0;
                    }
                }
            }

            onRunningChanged: {
                uiController.transitionRunning = running;
                if(running)printLog("from: " + from + " to: " + to)
                else printLog("from: " + from + " to: " + to +" done!")

                if(settingPopup.visible) {
                    closeSettingPopup();
                }
            }
        }
    ]

    MouseBlockArea {

        id: mouseBlockArea

        width: parent.width
        height: parent.height
        anchors.top: parent.top
        anchors.left: parent.left
        enabled: false

        onMouseClicked: {
            if (clickHandler) {
                clickHandler();
            }
        }

        Connections {
            target: mouseBlockArea.target

            enabled: mouseBlockArea.target !== undefined

            onVisibleChanged: {
                if (mouseBlockArea.target && !mouseBlockArea.target.visible) {
                    mouseBlockArea.enabled = false;
                }
            }
            onEnabledChanged: {
                if (mouseBlockArea.target && !mouseBlockArea.target.enabled) {
                    mouseBlockArea.enabled = false;
                }
            }
        }
    }

    SettingPopup {

        id: settingPopup

        objectName: "settingPopup"


        anchors.top: parent.top
        anchors.topMargin: styleSheet.getRValue(30)
        anchors.left: parent.left
        anchors.leftMargin: parent.width

        openedPositionProperty: "anchors.leftMargin"
        closedPositionProperty: "anchors.leftMargin"
        openPositionValue: parent.width - settingPopup.width - styleSheet.getRValue(30)
        closedPositionValue: parent.width//closedLeftMargin

        LayoutMirroring.enabled: systemProperties.isRTLLocale
        LayoutMirroring.childrenInherit: systemProperties.isRTLLocale

        z: 100

        onPopupAnimationRunningChanged: {
            if (state === state_opening) {
                root.blockMouseArea(settingPopup, null, true);
            } else if (state === state_opened) {
                root.blockMouseArea(settingPopup, settingPopup.close, true);
            }
        }

        onVisibleChanged: {
            console.log("settingPopupVisible :", visible, "state :", state);
            // prevent upexpected visible false
            if (!visible && state !== state_closed) {
                visible = true;
                return;
            }

            if (visible) {
                settingPopup.forceActiveFocus();
            } else {
                uiController.settingPopupClosed();
            }
        }

        onActiveFocusChanged: {
            if (activeFocus) {
                if (systemProperties.isExistSemiFocus) {
                    systemProperties.isExistSemiFocus = false;
                    if (systemProperties.semiFocusItem) {
                        systemProperties.semiFocusItem.semiFocus = false;
                    }
                    systemProperties.semiFocusItem = null;
                } else {
                    if (!settingPopup.visible) {
                        shelfListContainer.forceActiveFocus();
                    }
                }
            }
        }

        onClose: {
            if (!uiController.isEditMode && (root.state === "main" || uiController.isFullHome)) {
                shelfListContainer.forceActiveFocus();
            }
        }

        Connections {
            target: root
            onStateChanged: {
                if (root.state === "hidden") {
                    settingPopup.close();
                }
            }
        }
    }

    Loader {

        id: adLaunchLoadingLoader

        anchors.fill: parent

        active: systemProperties.showAdLaunchLoader

        onActiveChanged: {
            if(active) {
                interfaces.audioguide.readText(stringSheet.home_111, true);
                if (systemProperties.isExistSemiFocus) {
                    systemProperties.isExistSemiFocus = false;
                    systemProperties.semiFocusItem.semiFocus = false;
                    systemProperties.semiFocusItem = null;
                }
            }
        }

        enabled: active
        focus: active

        sourceComponent: Item {
            anchors.fill: parent

            Rectangle {
                anchors.fill: parent
                color: Qt.rgba(0, 0, 0, 0.8)
            }

            NewSpinner {
                anchors.centerIn: parent
                playing: systemProperties.showAdLaunchLoader
                bgColor: "#121212"
            }
        }
    }

    SettingPopupFeed {

        id: settingPopupFeed

        objectName: "settingPopupFeed"

        onOptionMenuClicked: {
            switch (id) {
            case "homeSettings":
                interfaces.application.goToHomeSettings();
                settingPopup.closed();
                break;
            case "userGuide":
                interfaces.application.goToUserGuideHomeMain();
                settingPopup.closed();
                break;
            }
        }

        Connections {
            target: settingPopup
            ignoreUnknownSignals: true

            onButtonClicked: {
                if (id === "done") {
                    root.closeSettingPopup();
                }
            }
        }
    }

    Connections {
        target: uiController

        ignoreUnknownSignals: true

        onSettingPopupClosed: {
            if (recentsLoader.active && recentsLoader.item) {
                recentsLoader.item.forceActiveFocus();
            }
        }

        onHomeShownChanged: {
            if(homeShown && root.needResetModel) {
                root.needResetModel = false;
                setModel("full")
            }
        }

        onSetFocusAfterAdLaunchFail: {
            shelfListContainer.forceActiveFocus();
        }

        onSetVoiceControlContext: {
            var intents = [];
            var selectables = [];

            selectables.push({
                                "itemId": root.shelfId + "=" + "recents",
                                "value": [stringSheet.home_269] // Recent Lists
                             });

            var select = {
                "intent": "Select",
                "isActiveFocus": false,
                "items": selectables
            };

            intents.push(select);
            uiController.pushIntents(root.shelfId, intents, true);

        }

        onPerformVoiceControl: {
            printLog("[MainView] performVoiceControl " +action.intent +"  " +  action.itemId)
            var result = true;
            var feedbackString = "";

            switch(action.intent) {
                case "Select":
                var actionItem = [];
                if (action.itemId.indexOf('=') !== -1) {
                    actionItem = action.itemId.split("=");
                }
                if (actionItem[1] === "recents") {
                    uiController.showRecents();
                    result = false;
                    feedbackString = stringSheet.home_269;
                }
                break;
            case "Scroll":
                switch(action.scroll) {
                case "down":
                    if(shelfList.atYEnd) {
                        result = false;
                        feedbackString = stringSheet.home_212;
                        break;
                    }

                    if(shelfListContainer.state !== "app" && (shelfList.currentIndex === shelfList.count - 1)) {
                        result = false;
                        feedbackString = stringSheet.home_212;
                        break;
                    }

                    wheelScroll(-120);
                    break;
                case "up":
                    if(shelfListContainer.state === "app" && topArea.currentIndex === 0) {
                        result = false;
                        feedbackString = stringSheet.home_211;
                        break;
                    }
                    wheelScroll(120);
                    break;

                case "first":
                case "top":
                    if(shelfListContainer.state === "app" && topArea.currentIndex === 0) {
                        feedbackString = stringSheet.home_211;
                        result = false;
                        break;
                    } else {
                        shelfListContainer.state = "app";
                        shelfList.positionViewAtBeginning();
                        shelfList.currentIndex = 0;
                    }
                    break;
                case "last":
                case "bottom":
                    if(shelfList.atYEnd || shelfList.currentIndex === shelfList.count - 1) {
                        result = false;
                        feedbackString = stringSheet.home_212;
                        break;
                    } else {
                        shelfListContainer.state = "list";
                        shelfList.positionViewAtEnd();
                        shelfList.currentIndex = shelfList.count - 1;
                    }
                    break;

                default:
                    return;
                }
                break;
            default:
                return;
            }

            reportAction(result, feedbackString);
        }
    }

    function blockMouseArea(target, clickHandler, deemed) {
        mouseBlockArea.target = target;
        mouseBlockArea.clickHandler = clickHandler;
        mouseBlockArea.needDeemed = deemed;
        mouseBlockArea.enabled = true;
    }

    Component.onCompleted: {
        shelfListContainer.anchors.verticalCenterOffset = root.height;
    }

    function initialize() {
        console.log("mainView initialize");
        interfaces.initApp.closeAnimation();
    }


    function setModel(currentState) {
        setShelfListModel(currentState);
    }

    function checkTopShelfGeneralGuide() {
        if (!systemProperties.initTopShelfCompleted) {
            console.log("[HOME_INIT] initTopShelfCompleted not yet");
            return;
        }
        if(uiController.windowActive && !systemProperties.networkConnected){
            console.log("[HOME_INIT] Window Active Network Guide not refreshed");
            return;
        }
        console.log("[HOME_INIT] initTopShelfCompleted");
        if (systemProperties.topShelfGuideNetworkCondition) {
            systemProperties.isTopShelfGuideNetwork = systemProperties.networkConnected === false;
        } else {
            systemProperties.isTopShelfGuideNetwork = false;
        }
        systemProperties.isTopShelfGuideEula = systemProperties.eulaStatus.generalTermsAllowed === false;
    }

    function startEdit(startPoint) {
        var s = "editMainPage";

        switch(startPoint) {
        case "app":
            s = "appEditPage";
            break;
        case "appEditButton":
            uiController.editTilePressed = true;
            if(rootWindow.cursorVisible) {
                main.mainList.currentIndex = main.mainList.count - 1;
            }
            s = "appEditPage";
            break;
        case "shelfEditButton":
            s = "editMainPage";
            break;
        }
        uiController.setEditModeState(s);
        uiController.goToState("editMenu");
    }

    function showOptionMenu() {
        settingPopupFeed.changeOptionMenuModel();

        settingPopup.pageHeaderModel = settingPopupFeed.settingPopupHeaderModel;
        settingPopup.pageComponentModel = settingPopupFeed.settingPopupComponentModel;

        root.createSettingPopup();
    }

    function createSettingPopup() {
        console.log("[MainView] createSettingPopup called!")
        settingPopup.open();
    }

    function closeSettingPopup() {
        console.log("[MainView] closeSettingPopup called!")
        settingPopup.close();
    }

    function reset() {
        printLog("[LIFECYCLE] RESET HOME");
        uiController.isRecentMode = false;
        shelfList.lastX = 0;
        if(!systemProperties.isTopShelfGuide) {
            shelfListContainer.state = "app";
        }

        root.resetShelves();
    }

    function resetShelfListContainerState() {
        var preState = shelfListContainer.state;
        var newState = preState;

        if (shelfList.focus) {
            if (topArea.count === 1 && shelfListContainer.state !== "list"){
                if (shelfList.currentIndex === 0) newState = "app";
                else newState = "list";
            }
            else newState = "list"
        } else {
            newState = "app";
        }

        if(systemProperties.isTopShelfGuide) return;

        console.log("resetShelfListContainerState : ", preState, newState)

        if (preState === newState) {
            if (shelfListContainer.state !== "list") {
                shelfList.y = Qt.binding(function(){return shelfList.shelfListY;})
                shelfList.currentIndex = 0;
            } else {
                shelfList.y = Qt.binding(function(){return styleSheet.screen.height/2 - shelfList.currentItem.height/2;})
            }
        } else {
            shelfListContainer.state = newState;
        }
    }

    function setShelfImpression(shelfId, shelfTitle, shelfIsOnScreenForNormalLog) {
        if(uiController.isHiddenMode) return;

        var shelfInfo;

        shelfInfo = {
            "shelfId" : shelfId,
            "shelfTitle": shelfTitle !== null ? shelfTitle : ""
        }
        interfaces.application.setShelfImpressionData(shelfInfo , shelfIsOnScreenForNormalLog);
        impressionSendTimer.restart();
    }

    function goToTop() {
        shelfListContainer.state = "app";
        appListArea.forceActiveFocus();
        uiController.userLogger.homeMoveTopButtonClicked();
        shelfList.positionViewAtBeginning();
        shelfList.currentIndex = 0;
        footerItemDelegate.focus = false;
        shelfList.currentItem.focus = true;
    }

    function getTopAreaHeight() {
        if (topArea.contentHeight > 0) {
            return (topArea.count === 1 && !interfaces.application.isDefaultShelfList) ? topArea.contentHeight + styleSheet.getRValue(65) : topArea.contentHeight + styleSheet.getRValue(30);
        } else {
            return topAreaHeight;
        }
    }

    function getHomeAppListAreaYPosition() {
        if (topArea.contentHeight > 0) {
            return topArea.y + topArea.height;
        } else {
            return topAreaYPos + topAreaHeight
        }
    }
}
