.import "Constants.js" as Constants
.import "Utils.js" as Utils
.import "../Interfaces/interfaceModelProcess.js" as InterfaceModelProcess

// var sponsoredAds = []

// grin: the only rows the home shows
function grinKeep(item) { return !!item && (item.shelfId === "HOME_SH_TOP" || item.shelfId === "HOME_SH_APPS"); }

class ShelfList {
    constructor(shelfModel, appInterfaces, systemProperties) {
        this._shelfData = [];
        this._shelfOrder = [];
        this._shelfTitle = {};
        this._savedShelfTitle = {};
        this.shelfModel = shelfModel;
        this.appInterfaces = appInterfaces;
        this.systemProperties = systemProperties;
        this._doNotSaveEditInfoShelves = [];
        this._firstIndexOfEditableShelf = 0;
        this._initial = false;

        this._isProcessing = false;
        this.preInitial = true;
    }

    init(state) {
        var self = this;
        self.preInitial = false;
        if (state === "half") {
            self.appInterfaces.getSDXShelfListData(function(response) {
                self._isProcessing = true;
                if (response) {
                    self._initByServerData(systemProperties.shelfListDataSDX);
                } else {
                    self._initByDefault();
                }
                self._makeShelfList();
            });
        } else if (state !== "half") {
            Utils.doDelayAction(this.appInterfaces, function() {
                self.appInterfaces.getSDXShelfListData(function(response) {
                    self._isProcessing = true;
                    if (response) {
                        self._initByServerData(systemProperties.shelfListDataSDX);
                    } else {
                        self._initByDefault();
                    }
                    self._makeShelfList();
                });
            }, 100, true, ()=>{ return uiController.introRan && !self._isProcessing});
        }
    }

    dummy() {
        var self = this;
        if (self.preInitial) {
            self.preInitial = false;
            printLog("make default Dummy shelf");

            self._initByDefault();
            self._makeShelfList();
        }
    }

    reset() {
        this._shelfData = [];
        this._shelfOrder = [];
        this._doNotSaveEditInfoShelves = [];
    }

    _initByServerData(shelfList) {
        this._shelfData = shelfList.concat([]);
    }

    _initByDefault() {
        if (systemProperties.isWEE) {
            this._shelfData = Constants.defaultFullShelfData_WEE.concat([]);
        }
        else if (systemProperties.sdpServerSetting === "Production") {
            systemProperties.shelfListDataSDX = Constants.defaultFullShelfDataProduction;
            this._shelfData = Constants.defaultFullShelfDataProduction.concat([]);
        }
        else {
            systemProperties.shelfListDataSDX = Constants.defaultFullShelfDataQA2;
            this._shelfData = Constants.defaultFullShelfDataQA2.concat([]);
        }
    }

    _makeShelfList() {
        var self = this;

        var shelfListData = [];
        var shelfTopListData = [];
        var appListRank = 2;
        var shelfListNotClearData = [];
        var loadedShelfsCount = 0;

        if(this._shelfData[0].shelfId !== "HOME_SH_TOP") {
            this._shelfData = Constants.topShelfData.concat(Constants.adShelfData).concat(this._shelfData);
        }

        /*
        * causing duplication of ad request when content recommendation is off
        */
        // if (!systemProperties.isContentRecommendation) {
        //     interfaces.advertisement.makeAdBanner();
        // }

        this._shelfData = this._filterShelfItem();
        // grin: minimal home — only the top area and the apps row (no trends, ads, previews, editors' picks).
        this._shelfData = this._shelfData.filter(grinKeep);

        this._shelfData = Utils.sortByShelfRank(this._shelfData);

        this._shelfData.some((el) => {
            if(el.shelfId === "HOME_SH_APPS") {
                appListRank = el.shelfRank;
                return true;
            }
        });

        this._getShelfOrder(function(shelfOrder) {
            self._shelfOrder = shelfOrder;

            if (self.appInterfaces.currentState !== "half" && !(self.appInterfaces.sdxNotReady || self.appInterfaces.isDefaultShelf)) {
                self._shelfData = Utils.sortByEditData(self._shelfData, self._shelfOrder, self._savedShelfTitle, appListRank);
            }

            self.appInterfaces.appListIndex = self._getAppListShelfIndex();

            self._shelfOrder = [];

            self._shelfData.map(function (item) {

                self._shelfOrder.push(item.shelfId);

                if (item.component === undefined) {
                    item.component = self._getShelfComponent(item);
                }

                if (self._shelfTitle[item.shelfId]) item.shelfTitle = self._shelfTitle[item.shelfId];

                if (!item.shelfTitle && item.shelfId === "HOME_SH_HOMEDASHBOARD") item.shelfTitle = systemProperties.homeDashboardTitle;

                console.log("shelfId : "+item.shelfId)
                loadedShelfsCount += 1;
                if (item.shelfId === "HOME_SH_APPS") {
                    self.appInterfaces.appListData = item;
                } else if (item.shelfId === "HOME_SH_TOP") {
                    shelfTopListData.push(item);
                } else if (item.shelfId === "HOME_SH_RECOMMENDED" && systemProperties.isContentRecommendation) {
                    shelfTopListData.push(item);
                } else if (item.shelfId === "HOME_SH_ADVERTISEMENT" && (!systemProperties.isContentRecommendation || systemProperties.isWEE)) {
                    shelfTopListData.push(item);
                } else {
                    if (self.systemProperties.exceptionRecommendation.indexOf(item.shelfId) > -1) {
                        shelfListNotClearData.push(item);
                    } else {
                        switch (item.shelfId) {
                        case "HOME_SH_HOMEDASHBOARD":
                            shelfListNotClearData.push(item);
                            break;
                        default:
                            break;
                        }
                    }
                    if (item.shelfId !== "HOME_SH_ADVERTISEMENT") {
                        shelfListData.push(item);
                    }
                    if (item.shelfId === "HOME_SH_INLINEADBANNER") {
                        // update ordering only
                        var inlineEntry = Constants.homeInlineBannerShelfData;
                        inlineEntry.shelfRank = item.shelfRank;
                        inlineEntry.index = inlineEntry.shelfRank - systemProperties.uneditableTopShelfList.length;
                        self.appInterfaces.inlineBannerOrder = inlineEntry.index;
                    }
                }
            });
            // If the number of Shelfs Loaded are 3 ie HOME_SH_TOP ,HOME_SH_APPS,HOME_SH_HOMEDASHBOARD Clear ShelfModel
            if(loadedShelfsCount === 3){
                systemProperties.needClearShelfModel = true;
            } else {
              systemProperties.needClearShelfModel = false;
            }
            if (systemProperties.isContentRecommendation) {
                if (self.shelfModel.count > 0) {
                    self.updateShelfModel(shelfListData);
                } else {
                    self.createShelfModel(shelfListData);
                }
            } else {
                if (shelfListNotClearData.length > 0) {
                    if (self.shelfModel.count > 0) {
                        self.updateShelfModel(shelfListNotClearData);
                    } else {
                        self.createShelfModel(shelfListNotClearData);
                    }
                }
            }

            if (self.appInterfaces.topListModel.count > 0) {
                self.updateTopShelfModel(shelfTopListData);
            } else {
                self.createTopShelfModel(shelfTopListData);
            }

            self.updateInlineBannerShelf();
            self.appInterfaces.shelfModelReady = true;
        });
        self._isProcessing = false;

        if (!systemProperties.isContentRecommendation) {
            interfaces.application.shelfDataRecommendationOff.length = 0;
            var shelfListTemp = this._shelfData.filter((item) => self.systemProperties.uneditableShelfList.indexOf(item.shelfId) === -1).filter((item) => self.systemProperties.uneditableTopShelfList.indexOf(item.shelfId) === -1).filter((item) => self.systemProperties.exceptionRecommendation.indexOf(item.shelfId) === -1);
            shelfListTemp.map(function (item) {
                var shelfDataOffItem = interfaces.application.getShelfDataRecommendationOff(item);
                if (shelfDataOffItem) {
                    shelfDataOffItem.init();
                }
            });
        }
    }

    addInlineAdBannerShelf(insertIdx) {
        return; // grin
        var self = this;
        var obj = {
            entry: Constants.homeInlineBannerShelfData
        };
        obj.entry.shelfData = self.appInterfaces.inlineAdData;
        var checkInlineBannerModel = self._checkExistInlineAdBanner()

        if (checkInlineBannerModel) {
            console.log("[inlineAd] already exist", JSON.stringify(checkInlineBannerModel));
            return;
        }
        self.shelfModel.insert(insertIdx, obj);
        console.log("[inlineAd] add to idx: "+insertIdx +", added: "+JSON.stringify(obj));
    }

    removeInlineAdBannerShelf() {
        for (var idx = 0; idx < this.shelfModel.count; idx++) {
            var entry = this.shelfModel.get(idx);
            if (!entry) {
                continue;
            } else {
                entry = entry.entry;
            }

            if (entry && entry.shelfId && entry.shelfId === "HOME_SH_INLINEADBANNER") {
                console.log("[inlineAd] remove inline banner @@");
                this.shelfModel.remove (idx, 1);
                return;
            }
        }
        console.log("[inlineAd] NOT removed ");
    }

    updateInlineBannerShelf () {
        return; // grin: no inline ad banner
        var self = this;
        var inlineBannerOrder = self.appInterfaces.inlineBannerOrder;
        var entry = self._checkExistInlineAdBanner();

        if (entry) {
            if (self.appInterfaces.needToShowInlineAdBanner && inlineBannerOrder === entry.index) {
                console.log("same index. skip");
                return;
            }
            console.log("[inlineAd] remove " + JSON.stringify(entry));
            this.removeInlineAdBannerShelf();
            entry.index = inlineBannerOrder;
        }
        if (!self.appInterfaces.needToShowInlineAdBanner) {
            return;
        }
        console.log("[inlineAd] add to "+inlineBannerOrder);
        var objData = {
            entry: Constants.homeInlineBannerShelfData
        };
        objData.entry.shelfData = self.appInterfaces.inlineAdData;
        if (this.shelfModel.count > inlineBannerOrder) {
            console.log("[inlineAd] insert to "+inlineBannerOrder);
            this.shelfModel.insert(inlineBannerOrder, {entry: Constants.homeInlineBannerShelfData});
        } else {
            this.shelfModel.insert(this.shelfModel.count, {entry: Constants.homeInlineBannerShelfData});
            console.log("[inlineAd] insert to "+0);
        }
    }

    _checkExistInlineAdBanner () {
        for (var idx = 0; idx < this.shelfModel.count; idx++) {
            var entry = this.shelfModel.get(idx);
            if (!entry) {
                continue;
            } else {
                entry = entry.entry;
            }

            if (entry && entry.shelfId && entry.shelfId === "HOME_SH_INLINEADBANNER") {
                entry.index = idx;
                return entry;
            }
        }
        return false;
    }

    updateShelfModel(shelfListData) {
        shelfListData = (shelfListData || []).filter(grinKeep); // grin
        var self = this;



        var needToRemove = [];

        for (var i = 0; i < this.shelfModel.count; i++) {
            var obj = this.shelfModel.get(i).entry;
            if (!shelfListData.some((item) => item.shelfId === obj.shelfId)) {
                needToRemove.push(obj);
            }
        }

        needToRemove.map(function (item) {
            for (var i = 0; i < self.shelfModel.count; i++) {
                var obj = self.shelfModel.get(i).entry;

                if (obj.shelfId === item.shelfId) {
                    self.shelfModel.remove(i,1);
                    break;
                }
            }
        });


        shelfListData.map(function (item, index) {
            var found = false;
            for (var i = 0; i < self.shelfModel.count; i++) {
                var obj = self.shelfModel.get(i).entry;

                if (obj.shelfId === item.shelfId) {
                    found = true;
                    break;
                }
            }

            if (!found) self.shelfModel.insert(index, {entry: item});
        });

        shelfListData.map(function (item, index) {
            for (var i = 0; i < self.shelfModel.count; i++) {
                var obj = self.shelfModel.get(i).entry;

                if (obj.shelfId === item.shelfId) {
                    if (index !== i) {
                        self.shelfModel.move(i, index, 1);
                    }
                    if (item.shelfData === "remove" || obj.shelfData === "remove") {
                        self.shelfModel.remove(index, 1);
                        self.shelfModel.insert(index, {entry: item});
                    }
                    break;
                }
            }
        });

        for (var j = 0; j < self.shelfModel.count; j++) {
            var dataObj = self.shelfModel.get(j).entry;
            systemProperties.shelfTitleUpdated(dataObj);
        }
    }

    clearShelfModel() {
        var self = this;
        self.shelfModel.clear();
    }

    createShelfModel(shelfListData) {
        shelfListData = (shelfListData || []).filter(grinKeep); // grin
        var self = this;
        shelfListData.map(function (item) {
            self.shelfModel.append({entry: self._createShelfModel(item)});
        });
    }

    _createShelfModel(item) {
        return item;
    }

    updateTopShelfModel(shelfTopListData) {
        shelfTopListData = (shelfTopListData || []).filter(grinKeep); // grin
        var self = this;

        // remove shelf
        var needToRemove = [];

        for (var i = 0; i < self.appInterfaces.topListModel.count; i++) {
            var obj = self.appInterfaces.topListModel.get(i).entry;
            if (!shelfTopListData.some((item) => item.shelfId === obj.shelfId)) {
                needToRemove.push(obj);
            }
        }

        needToRemove.map(function (item) {
            for (var i = 0; i < self.appInterfaces.topListModel.count; i++) {
                var obj = self.appInterfaces.topListModel.get(i).entry;

                if (obj.shelfId === item.shelfId) {
                    self.appInterfaces.topListModel.remove(i,1);
                    break;
                }
            }
        });


        shelfTopListData.map(function (item, index) {
            var found = false;
            for (var i = 0; i < self.appInterfaces.topListModel.count; i++) {
                var obj = self.appInterfaces.topListModel.get(i).entry;

                if (obj.shelfId === item.shelfId) {
                    found = true;
                    break;
                }
            }

            if (!found) self.appInterfaces.topListModel.insert(index, {entry: item});
        });

        shelfTopListData.map(function (item, index) {
            for (var i = 0; i < self.appInterfaces.topListModel.count; i++) {
                var obj = self.appInterfaces.topListModel.get(i).entry;

                if (obj.shelfId === item.shelfId) {
                    if (index !== i) self.appInterfaces.topListModel.move(i, index, 1);
                    break;
                }
            }
        });
    }

    createTopShelfModel(shelfTopListData) {
        shelfTopListData = (shelfTopListData || []).filter(grinKeep); // grin
        var self = this;

        shelfTopListData.map(function (item) {
            if(item.shelfId === "HOME_SH_APPS") {
                self.appInterfaces.appListData = item;
            } else {
                var found = false;
                for (var i = 0; i < self.appInterfaces.topListModel.count; i++) {
                    var obj = self.appInterfaces.topListModel.get(i).entry;

                    if (obj.shelfId === item.shelfId) {
                            found = true;
                            break;
                    }
                }
                if (!found) self.appInterfaces.topListModel.append({entry: item});                
            }
        });
    }

    _filterShelfItem() {
        var self = this;
        if (this.appInterfaces.currentState === "half") {
            var appListRank = 2;
            this._shelfData.some((el) => {
                if(el.shelfId === "HOME_SH_APPS") {
                    appListRank = el.shelfRank;
                    return true;
                }
            });
            if (self.appInterfaces.sdxNotReady || self.appInterfaces.isDefaultShelf) return this._shelfData.filter(item => item.shelfRank === appListRank);
            if (systemProperties.isWEE) return this._shelfData.filter(item => item.shelfRank <= appListRank && item.shelfRank !== 0 && item.shelfData.provider !== "SDP");
            else return this._shelfData.filter(item => item.shelfRank <= appListRank && item.shelfRank !== 0);

        } else {
            return this._shelfData.filter(function(item) {
                if (self.appInterfaces.isDefaultShelf || self.appInterfaces.sdxNotReady) {

                    if(systemProperties.isWEE){
                        if (!Constants.defaultFullShelfData_WEE.some((_item) => _item.shelfId === item.shelfId)) return false;
                    } else if(systemProperties.sdpServerSetting === "QA2"){
                        if (!Constants.defaultFullShelfDataQA2.some((_item) => _item.shelfId === item.shelfId)) return false;
                    } else {
                        if (!Constants.defaultFullShelfDataProduction.some((_item) => _item.shelfId === item.shelfId)) return false;
                    }

                    if (item.shelfData.provider === "SDP" || item.shelfData.provider === "CONTENTMINER") return false;

                }

                if (systemProperties.isWEE) {
                    if (item.shelfData.provider === "SDP") return false;
                }

                if (item.shelfData.provider === "CONTENTMINER") {
                    if (item.shelfId === "HOME_SH_CONTENT_PREVIEW") {

                        if(!item.shelfData && item.shelfData.parameter && item.shelfData.parameter.appId) {
                            return false;
                        }

                        return true;
                    }

                    if (interfaces.launchPoints.appIdExists[item.shelfData.parameter.appId] !== true) {
                        return false;
                    }

//                    else {
//                        if (interfaces.launchPoints.lockedApp[item.shelfData.parameter.appId] === true) {
//                            return false;
//                        }
//                    }
                }

                // has channel list?
                if (item.shelfId === "HOME_SH_LIVETV") {
                    if (interfaces.livetv.liveTVListModel.count === 0) {
                        if (systemProperties.lastLiveInputIsSOTT || (systemProperties.lastLiveInputIsSettop && !systemProperties.supportOnlineEPG) || !systemProperties.refreshCPList ||
                            systemDataStorage.channelList.length === 0) {
                            console.log("[HOME_MAIN] remove HOME_SH_LIVETV");
                            return false;
                        } else {
                            return true;
                        }
                    }
                }

                if (item.shelfId && item.shelfId.startsWith("HOME_SH_LGCHANNELS") && !systemProperties.supportDMOST) {
                    console.log("[HOME_MAIN] remove " + item.shelfId + ", supportDMOST : " + systemProperties.supportDMOST);
                    return false;
                }

                return true;
            });
        }
    }

    _getShelfComponent(obj) {
        if (obj.shelfId === "HOME_SH_INLINEADBANNER") {
            console.log("[inlineAd] creating inlineAdBanner ui @@");
            return Qt.resolvedUrl("../UserInterfaceLayer/Containers/Main/InlineAdBanner.qml");
        }
        if (obj.shelfData.parameter && obj.shelfData.provider === "DEVICE") {
            switch(obj.shelfData.parameter.appId) {
                case "topShelf": return systemProperties.isWEE ? Qt.resolvedUrl("../UserInterfaceLayer/Containers/Main/TopShelf_WEE.qml")
                                                               : Qt.resolvedUrl("../UserInterfaceLayer/Containers/Main/TopShelf.qml");
                case "wee": return Qt.resolvedUrl("../UserInterfaceLayer/Containers/Main/AdShelf.qml");
                case "appList": return systemProperties.isWEE ? Qt.resolvedUrl("../UserInterfaceLayer/Containers/Main/MainRibbon_WEE.qml")
                                                              : Qt.resolvedUrl("../UserInterfaceLayer/Containers/Main/MainRibbon.qml");
                case "com.webos.app.homeconnect": return Qt.resolvedUrl("../UserInterfaceLayer/Containers/Main/HomeDashboard.qml");
                case "com.webos.app.livetv": return Qt.resolvedUrl("../UserInterfaceLayer/Containers/Main/LiveTV.qml");
                case "com.webos.app.sportsalarm": return Qt.resolvedUrl("../UserInterfaceLayer/Containers/Main/SportsAlarm.qml");
            }
        }

        if(obj.shelfData.provider === "SDP") {
            return Qt.resolvedUrl("../UserInterfaceLayer/Containers/Main/Recommended.qml");
        }

        if(obj.shelfData.provider === "CONTENTMINER") {
            if(obj.shelfId === "HOME_SH_CONTENT_PREVIEW") {

                systemProperties.contentPreviewMenu = obj.shelfData.parameter.appId;

                return Qt.resolvedUrl("../UserInterfaceLayer/Containers/Main/CPDashboard.qml");
            }
            return Qt.resolvedUrl("../UserInterfaceLayer/Containers/Main/CommonShelf.qml")
        }
        return "";
    }

    moveShelf(from, to, startIndex, toIndex) {
        var self = this;
        /*
        After Reset the Initial Settings Launch Fullhome full shlef order loaded main view.
        Then launch the Edit Content List few List is not showing because below the list are uneditableShelfList 
        ["HOME_SH_EDITORSPICK", "HOME_SH_LGRECOMMEND_1", "HOME_SH_LGRECOMMEND_2", "HOME_SH_RECOMMENDED", "HOME_SH_TOP", "HOME_SH_APPS]
        Remaining Shelf list only showing Edit content list. 
        The list changed through Edit Content List not properly applied to Full Home.
        Reason:Fullhome shelf order is different & Edit content list order is different.
        Now order changed form main list index value so [Full Home] shelf order was properly update.
        The list changed through Edit Content List properly applied to Full Home.
        */
        var editShelfList =this.getEditableShelves();
        var editShelfLength=editShelfList.length;
        if (from >= editShelfLength || to >= editShelfLength) return false;
        from = this._shelfOrder.indexOf(editShelfList[from].shelfId);
        to = this._shelfOrder.indexOf(editShelfList[to].shelfId);
        /*
        Previously order changed from Edit content list index value so [Full Home] shelf is not update properly so comment below from & to.
        */
        //from += this._firstIndexOfEditableShelf;
        //to += this._firstIndexOfEditableShelf;
        var length = this._shelfData.length;
        if (from >= length || to >= length) return false;
        Utils.moveElement(this._shelfOrder, from, to);
        Utils.moveElement(this._shelfData, from, to);
        self.removeInlineAdBannerShelf();

        var editShelfWithoutDimmed=[];

        if(!systemProperties.isContentRecommendation) {
           editShelfList.map(function (item) {
               if(systemProperties.exceptionRecommendation.indexOf(item.shelfId) > -1) {
                   editShelfWithoutDimmed.push(item);
               }
           });
        }
        else{
            editShelfWithoutDimmed=editShelfList;
        }

        if (startIndex !== -1 && toIndex !== -1 && startIndex < editShelfWithoutDimmed.length && toIndex < editShelfWithoutDimmed.length) {

            var start = -1;
            var move = -1;

            for (var i = 0; i < self.shelfModel.count; i++) {
                var obj = self.shelfModel.get(i).entry;

                if (obj.shelfId === editShelfWithoutDimmed[startIndex].shelfId) {
                    start=i;
                }

                if (obj.shelfId === editShelfWithoutDimmed[toIndex].shelfId) {
                    move=i;
                }

                if(start!== -1 && move !== -1) {
                    break;
                }
            }

            if (start !== -1 && move !== -1) {
                this.shelfModel.move(start, move, 1);
            }
        }
        this._updateShelfOrder();
        self.updateInlineBannerShelf();
    }

    _getAppListShelfIndex() {
        var appListIndex = -1;
        this._shelfData.some(function (item, index) {
            if (item.shelfId === "HOME_SH_APPS") {
                appListIndex = index;
                return true;
            }
        });

        return appListIndex;
    }

    updateContentRecommendationShelf(shelfData) {
        var self = this;

        var shelfListData = [];
        var shelfListNotClearData = [];
        var shelfTopListData = [];

        if (!systemProperties.isContentRecommendation) {
            interfaces.advertisement.makeAdBanner();
        }

        this._shelfData.map(function (item) {
            if (item.shelfId === "HOME_SH_APPS") {
                self.appInterfaces.appListData = item;
            } else if (item.shelfId === "HOME_SH_TOP") {
                shelfTopListData.push(item);
            } else if (item.shelfId === "HOME_SH_RECOMMENDED" && systemProperties.isContentRecommendation) {
                shelfTopListData.push(item);
            } else if (item.shelfId === "HOME_SH_ADVERTISEMENT" && (!systemProperties.isContentRecommendation || systemProperties.isWEE)) {
                shelfTopListData.push(item);
            } else {
                if (self.systemProperties.exceptionRecommendation.indexOf(item.shelfId) > -1) {
                    shelfListNotClearData.push(item);
                } else {
                    switch (item.shelfId) {
                    case "HOME_SH_HOMEDASHBOARD":
                        shelfListNotClearData.push(item);
                        break;
                    default:
                        break;
                    }
                }
                if (item.shelfId !== "HOME_SH_ADVERTISEMENT" && item.shelfId !== "HOME_SH_INLINEADBANNER") {
                    shelfListData.push(item);
                }
                if (item.shelfId === "HOME_SH_INLINEADBANNER") {
                    // update ordering only
                    var inlineEntry = Constants.homeInlineBannerShelfData;
                    inlineEntry.shelfRank = item.shelfRank;
                    inlineEntry.index = inlineEntry.shelfRank - systemProperties.uneditableTopShelfList.length;
                    self.appInterfaces.inlineBannerOrder = inlineEntry.index;
                }
            }
        });

        if (systemProperties.isContentRecommendation) {
            if (self.shelfModel.count > 0) {
                self.updateShelfModel(shelfListData);
            } else {
                self.createShelfModel(shelfListData);
            }
        } else {
            self.clearShelfModel();
            if (shelfListNotClearData.length > 0) {
                if (self.shelfModel.count > 0) {
                    self.updateShelfModel(shelfListNotClearData);
                } else {
                    self.createShelfModel(shelfListNotClearData);
                }
            }
        }

        if (self.appInterfaces.topListModel.count > 0) {
            self.updateTopShelfModel(shelfTopListData);
        } else {
            self.createTopShelfModel(shelfTopListData);
        }
        self.updateInlineBannerShelf();
    }

    removeShelfFromEditData(shelfData) {
        this.removeShelf(shelfData);
        this._updateShelfOrder();
    }

    removeShelf(shelfData) {
        var self = this;

        this._shelfData = this._shelfData.filter((item) => item.shelfId !== shelfData.shelfId);
        this._shelfOrder = this._shelfOrder.filter((item) => item !== shelfData.shelfId);

        var shelfListData = [];
        var shelfTopListData = [];

        var appListRank = 2;
        this._shelfData.some((el) => {
            if(el.shelfId === "HOME_SH_APPS") {
                appListRank = el.shelfRank;
                return true;
            }
        });

        this._shelfData.map(function (item) {
            if (item.shelfRank > appListRank) {
                shelfListData.push(item);
            } else {
                if(self.appInterfaces.topListModel.count > 0) {
                    if(item.shelfId !== "HOME_SH_APPS") shelfTopListData.push(item);
                } else {
                    shelfTopListData.push(item);
                }
            }
        });

        if (shelfData.shelfRank > appListRank) {
            this.updateShelfModel(shelfListData);
        } else {
            this.updateTopShelfModel(shelfTopListData);
        }
        self.updateInlineBannerShelf();
    }

    _updateShelfOrder() {
        var self = this;
        var shelfOrderPropertyParam = {"appId":"com.webos.app.home", "key": "shelf_edit"};
        this.appInterfaces.services.getShelfListOrder(shelfOrderPropertyParam, function(response) {
            if (response && response.shelf_edit && response.shelf_edit.smart_service_country === self.systemProperties.serviceCountry) {
                response = response.shelf_edit;
            } else {
                response = {
                    "smart_service_country": self.systemProperties.serviceCountry
                };
            }
            response[self._getShelfOrderKey()] = self._shelfOrder.filter((item) => self.systemProperties.uneditableShelfList.indexOf(item) === -1).map((shelfId) => ({shelfId: shelfId, shelfTitle: self._shelfTitle[shelfId]}));
            shelfOrderPropertyParam.value = response;
            self.appInterfaces.services.setShelfListOrder(shelfOrderPropertyParam);
        });
    }

    _clearShelfOrder() {
        var self = this;
        var shelfOrderPropertyParam = {
            "appId":"com.webos.app.home", "key": "shelf_edit",
            "value": {
                "smart_service_country": self.systemProperties.serviceCountry
            }
        };

        self.appInterfaces.services.setShelfListOrder(shelfOrderPropertyParam);
    }

    _getShelfOrder(callback) {
        var self = this;
        var shelfOrderPropertyParam = {"appId":"com.webos.app.home", "key": "shelf_edit"};
        this.appInterfaces.services.getShelfListOrder(shelfOrderPropertyParam, function(response) {
            var order = [];
            if (response && response.shelf_edit && response.shelf_edit[self._getShelfOrderKey()] &&
                    response.shelf_edit.smart_service_country === self.systemProperties.serviceCountry &&
                    response.shelf_edit[self._getShelfOrderKey()][0] instanceof Object) {

                order = response.shelf_edit[self._getShelfOrderKey()].map(function(object) {
                    if (object.hasOwnProperty("shelfTitle")) {
                        self._savedShelfTitle[object.shelfId] = object.shelfTitle;
                    }
                    return object.shelfId;
                });

            } else if (response && response.shelf_edit &&
                       response.shelf_edit.smart_service_country !== self.systemProperties.serviceCountry) {
                self._clearShelfOrder();
            }
            callback(order);
        });
    }

    _getShelfOrderKey() {
        var ret = "default";
        if (this.systemProperties.userNumber) ret = this.systemProperties.userNumber;
        return ret;
    }

    getEditableShelves() {
        var self = this;
        var editableShelfList = this._shelfData.filter((item) => self.systemProperties.uneditableShelfList.indexOf(item.shelfId) === -1).filter((item) => self.systemProperties.uneditableTopShelfList.indexOf(item.shelfId) === -1);
        if (editableShelfList.length > 0) {
            for (var i = 0; i < this._shelfData.length; i++) {
                if (this._shelfData[i].shelfId === editableShelfList[0].shelfId) {
                    this._firstIndexOfEditableShelf = i;
                    break;
                }
            }

            this._doNotSaveEditInfoShelves = [];

            for (i = this._shelfData.length - 1; i > 0; i--) {
                if (this._shelfData[i].shelfId === editableShelfList[editableShelfList.length - 1].shelfId) {
                    break;
                } else {
                    this._doNotSaveEditInfoShelves.push(this._shelfData[i].shelfId);
                }
            }
        }
        return editableShelfList;
    }

    setShelfTitle(shelf, title) {
        if (!shelf) return;
        this._shelfData.some(function(item) {
            if (item.shelfId === shelf.shelfId) {
                item.shelfTitle = title;
                return true;
            }
        });

        this._shelfTitle[shelf.shelfId] = title;
        systemProperties.shelfTitleUpdated(this._shelfData);
    }
}

class ShelfData {
    constructor(shelfData) {
        this._init(shelfData);
    }

    init() {
        this.getContents();
    }

    _init(shelfData) {
        this.shelfData = shelfData.shelfData;
        this.shelfId = shelfData.shelfId;
        this.UIType = shelfData.UIType;
        this.component = shelfData.component;
        this._shelfData = shelfData;
        this.shelfRank = shelfData.shelfRank;
        this.title = "";
        this.hasCategory = false;
        this.appId = "";

        this.contents = [];
    }

    refresh(useCache) {
        var shelfData = systemProperties.shelfListDataSDX.find((shelf)=>shelf.shelfId === this.shelfId);
        if (shelfData) {
            this._init(shelfData);
        } else {
            this.reset();
        }
        this.getContents(useCache);
    }

    reset() {
        this.contents = [];
    }

    getContents() {

    }

    setModelProcessor(modelProcessor) {
        this.modelProcessor = modelProcessor;
    }


    updateModel() {
        if (this.modelProcessor && this.contents) {
            interfaces.application.contentDataChanged(this, true, this.contents);
        }
    }
}

class RecommendData extends ShelfData {
    constructor(shelfData, recommendInterface, checkContentEmpty = false) {
        super(shelfData);
        this.recommendInterface = recommendInterface;
        this.responseCache = "";
        this.timeStamp = "";
        this.timeInterval = "";
        this.checkContentEmpty = checkContentEmpty;
        this.recommendContents = [];
        this.sponsoredAdContents = [];
    }

    getContents(useCache) {
        var params = this.shelfData.parameter;
        var key = "";

        var self = this;

        if(useCache) {
            if(self.responseCache !== "") {
                self._processRecommendShelfData(self.responseCache);
                return;
            }
        }

        /*
            When Ai_Home, is not recievd within 3 Sec than sponsored ad is not displayed in recommended shelf.
            In-Order to improve sponsored ad request by fullhome, implemented below functionality
            First process the default recommended shelf with sponsored ad and then process with  real recommendation shelf data.
        */
        // if(systemProperties.setDefaultRecommend && self.shelfId === "HOME_SH_RECOMMENDED"){
        //     console.log("[RECOMMENDED] setDefaultRecommend :"+systemProperties.setDefaultRecommend+" self.shelfId: "+self.shelfId)
        //     var response;
        //     console.log("[RECOMMENDED] isCacheResponse Available :"+self.responseCache);
        //     if(self.responseCache && self.responseCache.serverResponse && self.responseCache.serverResponse.code === "200"){
        //         response = self.responseCache;
        //         var results = JSON.parse(response.serverResponse.response);
        //         if (results && results.hasOwnProperty("itemList") && results.itemList && results.itemList.length !== 0){
        //             var url = results.itemList[results.itemList.length-1].image.url;
        //             checkUrlStatus(results.itemList, results.itemList.length-1, url, function(dummyResponse){
        //                 self._processRecommendShelfData(response);
        //             });
        //         } else {
        //                     response = Constants.recommendedDefaultResponse;
        //                     self._processRecommendShelfData(response);
        //         }
        //     } else {
        //         response = Constants.recommendedDefaultResponse;
        //         self._processRecommendShelfData(response);
        //     }
        // }
        if(self.shelfId === "HOME_SH_RECOMMENDED" && self.recommendContents.length === 0){
            systemProperties.setDefaultRecommend = true;
            interfaces.promotion.stopAdWaitTimer();
            self._processRecommendShelfData(Constants.recommendedDefaultResponse);

        }

        if (params.hasOwnProperty('bodyData')) {
            if(params.hasOwnProperty('contentType') && params.contentType === "application/json") {
                for(var i = 0 ; i < Object.values(params.bodyData).length; i++) {
                    if(Object.values(params.bodyData)[i].indexOf("$") !== -1) {
                        key = Object.keys(params.bodyData)[i];
                        params.bodyData[key] = this.recommendInterface.getRecommendParam(key);
                        break;
                    }
                }
            } else {
                if(params.hasOwnProperty('contentType') && params.contentType === "application/x-www-form-urlencoded") {
                    var tempData = params.bodyData;
                    var spliteArr = tempData.split('$');
                    var afterData = "";
                    spliteArr.map(function(item) {
                        if(self.recommendInterface.checkProcessedParam(item)) {
                            var key = item;
                            item = self.recommendInterface.getRecommendParam(key);
                        }
                        afterData += item;
                    });
                    params.bodyData = afterData;
                }
                params.bodyData += "&lgchannels=" + (systemProperties.supportLGChannels ? "on" : "off");
                if (!systemProperties.supportLGChannels) {
                    console.log("[RECOMMENDED] supportDMOST: " + systemProperties.supportDMOST + ", hasIpChannel: " + systemProperties.hasIpChannel);
                }
            }
        }

        this.recommendInterface.getRecommendShelfData(params, function (response) {
            if (response === "timeout") return;

            /*
                In some cases, it is observe that when fullhome is launched without stable network connection and once response is received from server,
                shelf data is processed & results in default thumbnails.
                To avoid default thumbnails in recommended shelves, first check image server is accessible using XMLHttpRequest and then process shelf data
                based on status received from XMLHttpRequest.
            */
            // self._processRecommendShelfData(response);
            if (response && response.serverResponse && response.serverResponse.code === "200") {
                var results = JSON.parse(response.serverResponse.response);

                /* Server response parsing is handled for 2 special cases - Editos'Pick & Free TV */
                if (self.shelfId === "HOME_SH_EDITORSPICK" && results.hasOwnProperty("editorsPick")) {
                    results = results.editorsPick;
                }

                if (self.shelfId === "HOME_SH_FREE_TV" && results.hasOwnProperty("freetv")) {
                    results = results.freetv;
                }

                if (results && results.hasOwnProperty("itemList") && results.itemList && results.itemList.length !== 0){
                    var url = results.itemList[results.itemList.length-1].image.url;
                    console.log("[checkUrlStatus] " + self.shelfId);
                    self._checkUrl(response, results, self.shelfId);
                }
                else {
                    self.responseCache = "";
                    self._processRecommendShelfData(response);
                }
            }
            else {
                self.responseCache = "";
                self._processRecommendShelfData(response);
            }

            self.timeStamp = new Date().getTime();
        }, self.shelfId + "_SERVICE");
    }

    _checkUrl(response, results, shelfId) {
        var self = this;
        var url = results.itemList[results.itemList.length-1].image.url;
        this.recommendInterface.checkUrlStatus(shelfId, results.itemList, results.itemList.length-1, url, function(dummyResponse){
            if (dummyResponse) {
                self.responseCache = response;
            } else {
                self.responseCache = "";
            }

            self._processRecommendShelfData(response);
        });
    }

    resetTimeStamp() {
        console.log("[RECOMMENDED]resetTimeStamp");
        this.timeStamp = "";
    }

    _processRecommendShelfData(response) {
        console.log("[RECOMMENDED] processRecommendShelfData ", this.shelfId, this.checkContentEmpty);
        var self = this;
        if (response && response.serverResponse && response.serverResponse.code === "200") {
            this.recommendContents = [];
            var results = JSON.parse(response.serverResponse.response);
            var items = [];

            if (results.hasOwnProperty("expirationSpan")) {
                console.log("[RECOMMENDED] expirationSpan : " + results.expirationSpan)

                self.timeInterval = results.expirationSpan * 1000;
            }

            if (this.shelfId === "HOME_SH_EDITORSPICK" && results.hasOwnProperty("editorsPick")) {
                results = results.editorsPick;
            }

            if (this.shelfId === "HOME_SH_FREE_TV" && results.hasOwnProperty("freetv")) {
                results = results.freetv;
            }

            if (results && results.hasOwnProperty("itemList") && results.itemList && results.itemList.length !== 0) {

                items = results.itemList;

                if (results.hasOwnProperty("shelfTitle")) {
                    self.title = results.shelfTitle;
                } else {
                    self.title = "";
                }

                if (!systemProperties.isContentRecommendation && this.checkContentEmpty) {
                    interfaces.application.shelfList.setShelfTitle (self, self.title);
                }

                items.map(function(item, index) {
                    var obj = self.recommendInterface.createContentObject(item);
                    if(obj) {
                        obj.idx = index;
                        if (results.hasOwnProperty("recommendId")) {
                            obj.recommendId = results.recommendId;
                        } else {
                            obj.recommendId = "";
                        }
                        self.recommendContents.push(obj);
                        if(!self.hasCategory && obj.category !== "") self.hasCategory = true;
                    }
                });

                if(this.shelfRank === 1) {
                    prepareChannelIdList(self.recommendContents);
                }

                if (this.shelfRank === 1 && !uiController.isHalfMode && ((self.recommendContents.length > 0 && self.recommendContents[0].type !== "lastChannel") || self.recommendContents.length===0)) {

                    self.recommendContents.unshift({
                                              "image": {
                                                  "url": "",
                                              },
                                              "titleText": String("Recent Input"),
                                              "category": "",
                                              "onClick": {},
                                              "type": "lastChannel"
                                          });
                }

                var adSize = systemProperties.is4K ? Qt.size(600, 500) : Qt.size(300, 250);

                var promotionDataCnt = 0;
                self.sponsoredAdContents = [];
                if(this.shelfId === "HOME_SH_RECOMMENDED") {
                    if(systemProperties.homePromotionOn) {
                        interfaces.promotion.getRecommendedSponsoredAdData(function(promotionData) {
                            promotionData.forEach(function(sponsoredAd) {
                                promotionDataCnt++;
                                if(sponsoredAd.returnValue && !self.sponsoredAdContents.includes(sponsoredAd)) {
                                    self.sponsoredAdContents.push(sponsoredAd);
                                }
                            });
                            if(promotionDataCnt === promotionData.length) self.updateRecommendModel();
                        });
                    }
                } else {
                    getPromotionData(interfaces.promotion, this._shelfData, adSize, function(slotName, slotIndex, promotionData) {
                        promotionDataCnt++;
                        if (promotionData.hasOwnProperty("assetId")) {
                            var adObject = {
                                "promotionId": slotName,
                                "contextIndex": promotionData.contextIndex,
                                "assetId": promotionData.assetId,
                                "adIndex": slotIndex,
                                "image": {
                                    "url": promotionData.contentData,
                                    "width": adSize.width,
                                    "height": adSize.height,
                                    "bgColor": ""
                                },
                                "titleText": "",
                                "category": "",
                                "onClick": {
                                    "action": "advertisement",
                                    "contentData": promotionData
                                },
                                "type": "advertisement",
                                "sponsoredText": promotionData.sponsoredText
                            }
                            console.log(JSON.stringify(adObject));
                            var sponsoredAd = {
                                "slotIndex": slotIndex,
                                "adObject": adObject,
                                "returnValue": true
                            }
                            self.sponsoredAdContents.push(sponsoredAd);
                        }
                        // prevent flicking
                        if (promotionDataCnt === self._shelfData.adSlotData.slotId.length) self.updateRecommendModel();
                    });
                }
            }
        } else {
            console.log("[RECOMMEND] response error : " + JSON.stringify(response))
        }
        if (response) {
            if (!systemProperties.isContentRecommendation && this.checkContentEmpty) {
                if (self.recommendContents.length === 0) {
                    interfaces.application.shelfList._shelfData = interfaces.application.shelfList._shelfData.filter((item) => item.shelfId !== self.shelfId);
                    interfaces.application.shelfList._shelfOrder = interfaces.application.shelfList._shelfOrder.filter((item) => item.shelfId !== self.shelfId);
                    return;
                }
            }
            this.updateRecommendModel();
        }
    }

    updateRecommendModel() {
        var self = this;
        self.contents = [];

        self.recommendContents.map(function (item) {
            self.contents.push(item);
        });

        self.sponsoredAdContents.sort((adSlot1,adSlot2) => (adSlot1.slotIndex > adSlot2.slotIndex ? 1 : -1));

        this.sponsoredAdContents.map(function (item) {
            self.contents.splice(item.slotIndex,0,item.adObject);
        });

        console.log("[updateRecommendModel] updateModel");

        self.updateModel();
    }
}

class CommonShelfData extends ShelfData {
    constructor(shelfData, shelfInterface, checkContentEmpty = false) {
        super(shelfData);
        this.shelfInterface = shelfInterface;
        this.checkContentEmpty = checkContentEmpty;
    }


    getContents() {
        var self = this;
        var launchPoint = this.shelfInterface.getLaunchPointById(this.shelfData.parameter.appId);

        this.shelfInterface.getContentByInstanceService(launchPoint.launchPointId, function (response) {
            if (response === "timeout") return;
             /*
                In some cases, it is observe that when fullhome is launched without stable network connection and once response is received from server,
                shelf data is processed & results in default thumbnails.
                To avoid default thumbnails in common shelves, first check image server is accessible using XMLHttpRequest and then process shelf data
                based on status received from XMLHttpRequest.
            */
            if (response.contents && response.contents.length !== 0 && launchPoint.launchPointId){
                console.log("[checkUrlStatus] " + launchPoint.launchPointId);
                self._checkUrl(response, launchPoint);
            }
            else self._processShelfData(response, launchPoint);
        });

    }

    _checkUrl(response, launchPoint) {
        var self = this;
        var url = response.contents[response.contents.length-1].image.url;
        this.shelfInterface.checkUrlStatus(launchPoint.launchPointId, response.contents, response.contents.length-1, url, function(dummyResponse){
            self._processShelfData(response, launchPoint);
        });
    }

    _getAppCategoryTitle(appId) {
        var title = "";

        systemProperties.launchPoints.some(function(obj) {
            if(obj.id === appId) {
                title = obj.title;
                return true;
            }
        });

        return title;
    }

    _processShelfData(response, launchPoint) {
        var self = this;
        if (response.contents && response.contents.length !== 0) {
            this.contents = [];
            var results = response.contents;
            var items = [];
            var dest = [];
            var titleData = {};

            items = response.contents;

            if (results.hasOwnProperty("shelfTitle") && results.shelfTitle) {
                this.title = results.shelfTitle;
            } else if (this._shelfData.hasOwnProperty("shelfTitle")) {
                this.title = this._shelfData.shelfTitle;
            } else {
                this.title = this._getAppCategoryTitle(this.shelfData.parameter.appId);
            }

            if (!systemProperties.isContentRecommendation && this.checkContentEmpty) {
                interfaces.application.shelfList.setShelfTitle (self, self.title)
            }

            items.map(function(item){
                item = InterfaceModelProcess.convertPreviewItemValue(item, self.ShelfData);
            });

            InterfaceModelProcess.sortByCategory(items, dest, null);
            var isMultipleValueCheck

            items = dest;
            items.map(function(item){
                if(item.type === "title") {
                    titleData = item;
                }

                if(self.shelfData.shelfId === "HOME_SH_YOUTUBE.LEANBACK.V4") {
                    item.showDefaultBorder = true;
                }

                if(launchPoint.id === "com.webos.app.browser" && item.type === "guide") {
                    item.detailType = "browser_guide";
                    item.subText = item.buttonText;
                }

                if (results.hasOwnProperty("recommendId")) {
                    item.recommendId = results.recommendId;
                } else {
                    item.recommendId = "";
                }

                if(self.shelfData.parameter.appId==="amazon"){
                    isMultipleValueCheck =  (item.isMultipleShelf !== null && !item.isMultipleShelf);
                    if(!item.isMultipleShelf || item.isMultipleShelf !=='Y'){
                        return;
                    }
                }

                if(InterfaceModelProcess.isImageReadyToShow(item)) {
                    self.contents.push(item);
                }
                if(!self.hasCategory && item.category !== "") self.hasCategory = true;
            });

            if(launchPoint.id !== "com.webos.app.browser") {
                if(isMultipleValueCheck){
                    if(self.contents.length)
                     this.contents.push(this._getTitleTile(titleData, launchPoint));
                }
                else{
                    this.contents.push(this._getTitleTile(titleData, launchPoint));
                }
            }


            var adSize = Qt.size(300, 250);

            var promotionDataCnt = 0;

            getPromotionData(interfaces.promotion, this._shelfData, adSize, function(slotName, slotIndex, promotionData) {
                promotionDataCnt++;
                if (promotionData.hasOwnProperty("assetId")) {
                    var adObject = {
                        "promotionId": slotName,
                        "contextIndex": promotionData.contextIndex,
                        "assetId": promotionData.assetId,
                        "adIndex": slotIndex,
                        "image": {
                            "url": promotionData.contentData,
                            "width": adSize.width,
                            "height": adSize.height,
                            "bgColor": ""
                        },
                        "titleText": "",
                        "category": "",
                        "onClick": {
                            "action": "advertisement",
                            "contentData": promotionData
                        },
                        "type": "advertisement",
                        "sponsoredText": promotionData.sponsoredText
                    }
                    self.contents.splice(slotIndex, 0, adObject);
                }
                // prevent flicking
                if (promotionDataCnt === self._shelfData.adSlotData.slotId.length) self.updateModel();
            });
        }
        if (!systemProperties.isContentRecommendation && this.checkContentEmpty) {
            if (self.contents.length === 0) {
                interfaces.application.shelfList._shelfData = interfaces.application.shelfList._shelfData.filter((item) => item.shelfId !== self.shelfId);
                interfaces.application.shelfList._shelfOrder = interfaces.application.shelfList._shelfOrder.filter((item) => item.shelfId !== self.shelfId);
                return;
            }
        }
        this.updateModel();
    }

    _getTitleTile(titleData, currentLaunchPointObject) {
        var description, lp;

        lp = {
            "contentId": titleData.onClick.contentId && titleData.onClick.contentId !== "" ? titleData.onClick.contentId : "",
            "targetAppId": titleData.onClick.targetAppId && titleData.onClick.targetAppId !== "" ? titleData.onClick.targetAppId : currentLaunchPointObject.id,
            "launchParam": titleData.onClick.launchParam && titleData.onClick.launchParam !== null ? titleData.onClick.launchParam : currentLaunchPointObject.params
        }

        var header = {
            "type": "appTitle",
            "onClick": lp,
            "defaultImage": {},
            "image": {url: currentLaunchPointObject.mediumLargeIcon || currentLaunchPointObject.largeIcon},
            "titleText": currentLaunchPointObject.title,
            "subText": "",//description,
            "iconColor": currentLaunchPointObject.iconColor,
            "lptype": currentLaunchPointObject.lptype,
            "extraLargeIcon": currentLaunchPointObject.extraLargeIcon,
            "icon": currentLaunchPointObject.icon,
            "largeIcon": currentLaunchPointObject.largeIcon,
            "mediumLargeIcon": currentLaunchPointObject.mediumLargeIcon
        }
        header.agText = currentLaunchPointObject.title;

        return header;
    }
}

class CPShelfData extends ShelfData {
    constructor(shelfData, previewInterface) {
        super(shelfData);
        this.previewInterface = previewInterface;
    }

    getContents() {
        var self = this;

        this.previewInterface.services.getAllContents({}, function(response) {
            var responseList = response.allContents;

            var filteredList = [];
            var candidate = [];
            var contentPreviewNotEmpty = false;
            var contentPreviewMenu = self.shelfData.parameter.appId;
            for(var i = 0; i < responseList.length; i++) {
                for(var j = 0; j < systemProperties.launchPoints.length; j++) {
                    if(responseList[i].launchPointId === systemProperties.launchPoints[j].launchPointId) {
                        if(contentPreviewMenu.length > 0) {
                            for(var k = 0; k < contentPreviewMenu.length; k++) {
                                if(responseList[i].contents && responseList[i].contents[0].onClick && responseList[i].contents[0].onClick.targetAppId === contentPreviewMenu[k]) {
                                    candidate.push(responseList[i]);
                                }
                            }
                        }
                    }
                }
            }

            if(contentPreviewMenu.length > 0) {
                for(var i = 0; i< contentPreviewMenu.length; i++) {
                    for(var j = 0; j < candidate.length; j++) {
                        if(candidate[j].contents && candidate[j].contents[0].onClick && candidate[j].contents[0].onClick.targetAppId === contentPreviewMenu[i]) {
                            filteredList.push(candidate[j]);
                        }
                    }
                }
            }

            if(response.returnValue) {
                contentPreviewNotEmpty = self.processCPResponse(filteredList);
            }

            if (!contentPreviewNotEmpty) {
                interfaces.application.shelfList._shelfData = interfaces.application.shelfList._shelfData.filter((item) => item.shelfId !== self.shelfId);
                interfaces.application.shelfList._shelfOrder = interfaces.application.shelfList._shelfOrder.filter((item) => item.shelfId !== self.shelfId);
            } else {
                interfaces.application.shelfList.setShelfTitle(self, stringSheet.home_246);
            }
        });
    }

    processCPResponse(response) {
        var self = this;

        var launchPointList = response;
        var cpList = [];
        var candidate = [];
        var contentPreviewMenu = self.shelfData.parameter.appId;
        var contentPreviewNotEmpty = false;

        for(var i in launchPointList) {
            if(launchPointList[i] && launchPointList[i].launchPointId) {
                cpList.push({"lpId":launchPointList[i].launchPointId, "title": self.getLpInfo(launchPointList[i].launchPointId).titleName, "id": self.getLpInfo(launchPointList[i].launchPointId).id});
            }
        }

        cpList.map(function(item) {
            candidate.push(item.id);
        });

        if(contentPreviewMenu.length > 0) {
            contentPreviewMenu.some(function(obj) {
                if(candidate.indexOf(obj) > -1) {
                    contentPreviewNotEmpty = true;
                    return true;
                }
            });
        }
        return contentPreviewNotEmpty;
    }

    getLpInfo(lpId) {
        var titleName = "";
        var id = "";

        systemProperties.launchPoints.some(function(obj) {
            if(obj.launchPointId === lpId) {
                titleName = obj.title;
                id = obj.id;
                return true;
            }
        });
        return {"titleName":titleName, "id":id};
    }
}

// callback(slotIndex, promotionData)
// adSize: Qt.size
function getPromotionData(promotionInterface, shelfData, adSize, callback) {

    function doProcess(slotId, slotIndex, adSize, callback) {
            promotionInterface.requestBannerInfoWithoutContextIndex(slotId, adSize, function(promotionData) {
                callback(slotId, slotIndex, promotionData);
            });
    }

    if (shelfData.hasOwnProperty("adSlotData")) {
        shelfData.adSlotData.slotId.map(function (slotId, index) {
            doProcess(slotId, shelfData.adSlotData.slotIndex[index], adSize, callback);
        });
    }
}

function prepareChannelIdList(recommendContents) {
    interfaces.livePlayback.channelIdList = [];

    recommendContents.map(function(obj){
        if(obj && obj.type === "live" && obj.onClick && obj.onClick.livepip && obj.onClick.launchParam && obj.onClick.launchParam.channelId) {
            interfaces.livePlayback.channelIdList.push(obj.onClick.launchParam.channelId);
        }
    });

    if(interfaces.livePlayback.channelIdList.length > 0) {
        interfaces.livePlayback.prepareChannelIdListMediaUrls();
    }
}
