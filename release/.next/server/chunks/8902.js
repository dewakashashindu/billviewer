"use strict";exports.id=8902,exports.ids=[8902],exports.modules={55917:(a,b,c)=>{c.d(b,{Nr:()=>g,if:()=>f});let d=new Map,e=0;function f(a,b,c){let f=Date.now();!function(a){if((e+=1)%50!=0)return;let b=Date.now();for(let[c,e]of d)e.hits=e.hits.filter(c=>b-c<a),0===e.hits.length&&d.delete(c)}(c);let g=d.get(a)??{hits:[]};if(g.hits=g.hits.filter(a=>f-a<c),g.hits.length>=b){let b=Math.max(1,Math.ceil(((g.hits[0]??f)+c-f)/1e3));return d.set(a,g),{allowed:!1,remaining:0,retryAfterSeconds:b}}return g.hits.push(f),d.set(a,g),{allowed:!0,remaining:Math.max(0,b-g.hits.length),retryAfterSeconds:0}}function g(a){let b=a.get("x-forwarded-for");return b?b.split(",")[0].trim():a.get("x-real-ip")||a.get("cf-connecting-ip")||"unknown"}},98902:(a,b,c)=>{c.d(b,{HA:()=>j,L7:()=>i,hs:()=>l});var d=c(51084),e=c.n(d),f=c(8216),g=c(55917);let h=null;function i(){return h||(h=(async()=>{let a=await (0,f.d)();await a.request().query(`
IF OBJECT_ID(N'dbo.Tbl_UserLoginAudit',N'U') IS NULL
CREATE TABLE dbo.Tbl_UserLoginAudit(
 Id BIGINT IDENTITY(1,1) NOT NULL PRIMARY KEY,
 LoginAt DATETIME2(0) NOT NULL,
 UserId NVARCHAR(50) NOT NULL CONSTRAINT DF_LoginAudit_UserId DEFAULT(''),
 LoginName NVARCHAR(100) NOT NULL,
 UserName NVARCHAR(200) NOT NULL CONSTRAINT DF_LoginAudit_UserName DEFAULT(''),
 Success BIT NOT NULL,
 FailReason NVARCHAR(200) NOT NULL CONSTRAINT DF_LoginAudit_FailReason DEFAULT(''),
 IpAddress NVARCHAR(45) NOT NULL CONSTRAINT DF_LoginAudit_Ip DEFAULT(''),
 ForwardedFor NVARCHAR(500) NOT NULL CONSTRAINT DF_LoginAudit_Fwd DEFAULT(''),
 GeoCountry NVARCHAR(100) NOT NULL CONSTRAINT DF_LoginAudit_GeoCountry DEFAULT(''),
 GeoRegion NVARCHAR(100) NOT NULL CONSTRAINT DF_LoginAudit_GeoRegion DEFAULT(''),
 GeoCity NVARCHAR(100) NOT NULL CONSTRAINT DF_LoginAudit_GeoCity DEFAULT(''),
 GeoLatitude DECIMAL(9,6) NOT NULL CONSTRAINT DF_LoginAudit_GeoLat DEFAULT(0),
 GeoLongitude DECIMAL(9,6) NOT NULL CONSTRAINT DF_LoginAudit_GeoLon DEFAULT(0),
 GeoTimezone NVARCHAR(100) NOT NULL CONSTRAINT DF_LoginAudit_GeoTz DEFAULT(''),
 Isp NVARCHAR(200) NOT NULL CONSTRAINT DF_LoginAudit_Isp DEFAULT(''),
 ConnectionType NVARCHAR(50) NOT NULL CONSTRAINT DF_LoginAudit_ConnType DEFAULT(''),
 IsVpnOrProxy BIT NOT NULL CONSTRAINT DF_LoginAudit_Vpn DEFAULT(0),
 DeviceType NVARCHAR(30) NOT NULL CONSTRAINT DF_LoginAudit_DeviceType DEFAULT(''),
 DeviceModel NVARCHAR(150) NOT NULL CONSTRAINT DF_LoginAudit_DeviceModel DEFAULT(''),
 Browser NVARCHAR(80) NOT NULL CONSTRAINT DF_LoginAudit_Browser DEFAULT(''),
 BrowserVersion NVARCHAR(40) NOT NULL CONSTRAINT DF_LoginAudit_BrowserVer DEFAULT(''),
 OsName NVARCHAR(80) NOT NULL CONSTRAINT DF_LoginAudit_OsName DEFAULT(''),
 OsVersion NVARCHAR(40) NOT NULL CONSTRAINT DF_LoginAudit_OsVer DEFAULT(''),
 AcceptLanguage NVARCHAR(100) NOT NULL CONSTRAINT DF_LoginAudit_Lang DEFAULT(''),
 ClientHints NVARCHAR(500) NOT NULL CONSTRAINT DF_LoginAudit_Hints DEFAULT(''),
 UserAgent NVARCHAR(1000) NOT NULL CONSTRAINT DF_LoginAudit_Ua DEFAULT(''),
 DeviceKey NVARCHAR(200) NOT NULL CONSTRAINT DF_LoginAudit_DeviceKey DEFAULT(''),
 LocationCode NVARCHAR(20) NOT NULL CONSTRAINT DF_LoginAudit_Loc DEFAULT(''),
 SessionRef NVARCHAR(64) NOT NULL CONSTRAINT DF_LoginAudit_SessionRef DEFAULT(''),
 IsNewDevice BIT NOT NULL CONSTRAINT DF_LoginAudit_NewDevice DEFAULT(0),
 IsNewLocation BIT NOT NULL CONSTRAINT DF_LoginAudit_NewLocation DEFAULT(0),
 GeoSource NVARCHAR(50) NOT NULL CONSTRAINT DF_LoginAudit_GeoSource DEFAULT('')
);
-- Remove columns that are no longer used (browser-GPS was dropped).
IF COL_LENGTH('dbo.Tbl_UserLoginAudit','PreciseLatitude') IS NOT NULL ALTER TABLE dbo.Tbl_UserLoginAudit DROP COLUMN PreciseLatitude;
IF COL_LENGTH('dbo.Tbl_UserLoginAudit','PreciseLongitude') IS NOT NULL ALTER TABLE dbo.Tbl_UserLoginAudit DROP COLUMN PreciseLongitude;
IF COL_LENGTH('dbo.Tbl_UserLoginAudit','PreciseAccuracyM') IS NOT NULL ALTER TABLE dbo.Tbl_UserLoginAudit DROP COLUMN PreciseAccuracyM;
IF COL_LENGTH('dbo.Tbl_UserLoginAudit','PreciseLabel') IS NOT NULL ALTER TABLE dbo.Tbl_UserLoginAudit DROP COLUMN PreciseLabel;
IF COL_LENGTH('dbo.Tbl_UserLoginAudit','LocationSource') IS NOT NULL ALTER TABLE dbo.Tbl_UserLoginAudit DROP COLUMN LocationSource;
IF COL_LENGTH('dbo.Tbl_UserLoginAudit','GeoSource') IS NULL ALTER TABLE dbo.Tbl_UserLoginAudit ADD GeoSource NVARCHAR(50) NOT NULL CONSTRAINT DF_LoginAudit_GeoSource DEFAULT('');
-- No NULLs anywhere: backfill existing rows, then lock the columns down.
UPDATE dbo.Tbl_UserLoginAudit SET UserId=ISNULL(UserId,''),UserName=ISNULL(UserName,''),FailReason=ISNULL(FailReason,''),IpAddress=ISNULL(IpAddress,''),ForwardedFor=ISNULL(ForwardedFor,''),GeoCountry=ISNULL(GeoCountry,''),GeoRegion=ISNULL(GeoRegion,''),GeoCity=ISNULL(GeoCity,''),GeoLatitude=ISNULL(GeoLatitude,0),GeoLongitude=ISNULL(GeoLongitude,0),GeoTimezone=ISNULL(GeoTimezone,''),Isp=ISNULL(Isp,''),ConnectionType=ISNULL(ConnectionType,''),IsVpnOrProxy=ISNULL(IsVpnOrProxy,0),DeviceType=ISNULL(DeviceType,''),DeviceModel=ISNULL(DeviceModel,''),Browser=ISNULL(Browser,''),BrowserVersion=ISNULL(BrowserVersion,''),OsName=ISNULL(OsName,''),OsVersion=ISNULL(OsVersion,''),AcceptLanguage=ISNULL(AcceptLanguage,''),ClientHints=ISNULL(ClientHints,''),UserAgent=ISNULL(UserAgent,''),DeviceKey=ISNULL(DeviceKey,''),LocationCode=ISNULL(LocationCode,''),SessionRef=ISNULL(SessionRef,''),GeoSource=ISNULL(GeoSource,'');
ALTER TABLE dbo.Tbl_UserLoginAudit ALTER COLUMN UserId NVARCHAR(50) NOT NULL;
ALTER TABLE dbo.Tbl_UserLoginAudit ALTER COLUMN UserName NVARCHAR(200) NOT NULL;
ALTER TABLE dbo.Tbl_UserLoginAudit ALTER COLUMN FailReason NVARCHAR(200) NOT NULL;
ALTER TABLE dbo.Tbl_UserLoginAudit ALTER COLUMN IpAddress NVARCHAR(45) NOT NULL;
ALTER TABLE dbo.Tbl_UserLoginAudit ALTER COLUMN ForwardedFor NVARCHAR(500) NOT NULL;
ALTER TABLE dbo.Tbl_UserLoginAudit ALTER COLUMN GeoCountry NVARCHAR(100) NOT NULL;
ALTER TABLE dbo.Tbl_UserLoginAudit ALTER COLUMN GeoRegion NVARCHAR(100) NOT NULL;
ALTER TABLE dbo.Tbl_UserLoginAudit ALTER COLUMN GeoCity NVARCHAR(100) NOT NULL;
ALTER TABLE dbo.Tbl_UserLoginAudit ALTER COLUMN GeoLatitude DECIMAL(9,6) NOT NULL;
ALTER TABLE dbo.Tbl_UserLoginAudit ALTER COLUMN GeoLongitude DECIMAL(9,6) NOT NULL;
ALTER TABLE dbo.Tbl_UserLoginAudit ALTER COLUMN GeoTimezone NVARCHAR(100) NOT NULL;
ALTER TABLE dbo.Tbl_UserLoginAudit ALTER COLUMN Isp NVARCHAR(200) NOT NULL;
ALTER TABLE dbo.Tbl_UserLoginAudit ALTER COLUMN ConnectionType NVARCHAR(50) NOT NULL;
ALTER TABLE dbo.Tbl_UserLoginAudit ALTER COLUMN IsVpnOrProxy BIT NOT NULL;
ALTER TABLE dbo.Tbl_UserLoginAudit ALTER COLUMN DeviceType NVARCHAR(30) NOT NULL;
ALTER TABLE dbo.Tbl_UserLoginAudit ALTER COLUMN DeviceModel NVARCHAR(150) NOT NULL;
ALTER TABLE dbo.Tbl_UserLoginAudit ALTER COLUMN Browser NVARCHAR(80) NOT NULL;
ALTER TABLE dbo.Tbl_UserLoginAudit ALTER COLUMN BrowserVersion NVARCHAR(40) NOT NULL;
ALTER TABLE dbo.Tbl_UserLoginAudit ALTER COLUMN OsName NVARCHAR(80) NOT NULL;
ALTER TABLE dbo.Tbl_UserLoginAudit ALTER COLUMN OsVersion NVARCHAR(40) NOT NULL;
ALTER TABLE dbo.Tbl_UserLoginAudit ALTER COLUMN AcceptLanguage NVARCHAR(100) NOT NULL;
ALTER TABLE dbo.Tbl_UserLoginAudit ALTER COLUMN ClientHints NVARCHAR(500) NOT NULL;
ALTER TABLE dbo.Tbl_UserLoginAudit ALTER COLUMN UserAgent NVARCHAR(1000) NOT NULL;
ALTER TABLE dbo.Tbl_UserLoginAudit ALTER COLUMN DeviceKey NVARCHAR(200) NOT NULL;
ALTER TABLE dbo.Tbl_UserLoginAudit ALTER COLUMN LocationCode NVARCHAR(20) NOT NULL;
ALTER TABLE dbo.Tbl_UserLoginAudit ALTER COLUMN SessionRef NVARCHAR(64) NOT NULL;
ALTER TABLE dbo.Tbl_UserLoginAudit ALTER COLUMN GeoSource NVARCHAR(50) NOT NULL;
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name='IX_LoginAudit_LoginAt' AND object_id=OBJECT_ID(N'dbo.Tbl_UserLoginAudit'))
 CREATE INDEX IX_LoginAudit_LoginAt ON dbo.Tbl_UserLoginAudit(LoginAt DESC);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name='IX_LoginAudit_LoginName' AND object_id=OBJECT_ID(N'dbo.Tbl_UserLoginAudit'))
 CREATE INDEX IX_LoginAudit_LoginName ON dbo.Tbl_UserLoginAudit(LoginName,LoginAt DESC);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name='IX_LoginAudit_SessionRef' AND object_id=OBJECT_ID(N'dbo.Tbl_UserLoginAudit'))
 CREATE INDEX IX_LoginAudit_SessionRef ON dbo.Tbl_UserLoginAudit(SessionRef);`)})().catch(a=>{throw h=null,a})),h}function j(a){let b=(a??"").trim();if(!b||"unknown"===b.toLowerCase())return"unknown";let c=/^\[(.+)\](?::\d+)?$/.exec(b);c&&(b=c[1]),b.toLowerCase().startsWith("::ffff:")&&(b=b.slice(7));let d=/^(\d{1,3}(?:\.\d{1,3}){3}):\d+$/.exec(b);return d?d[1]:b.includes(".")&&2===b.split(":").length?b.split(":")[0]:b}async function k(a){let b={country:"",region:"",city:"",latitude:null,longitude:null,timezone:"",isp:"",connectionType:"",isProxy:null,source:""};try{let c=await fetch(`https://ipwho.is/${encodeURIComponent(a)}`,{signal:AbortSignal.timeout(2e3)});if(c.ok){let a=await c.json();if(a&&!1!==a.success){let c=a.connection??{};return{...b,country:String(a.country??"").slice(0,100),region:String(a.region??"").slice(0,100),city:String(a.city??"").slice(0,100),latitude:"number"==typeof a.latitude?a.latitude:null,longitude:"number"==typeof a.longitude?a.longitude:null,timezone:String((a.timezone??{}).id??"").slice(0,100),isp:String(c.isp??c.org??"").slice(0,200),connectionType:String(a.type??"").slice(0,50),source:"ipwho.is"}}}}catch{}try{let c=await fetch(`https://ipapi.co/${encodeURIComponent(a)}/json/`,{signal:AbortSignal.timeout(2500)});if(c.ok){let a=await c.json();if(a&&!a.error)return{...b,country:String(a.country_name??"").slice(0,100),region:String(a.region??"").slice(0,100),city:String(a.city??"").slice(0,100),latitude:"number"==typeof a.latitude?a.latitude:null,longitude:"number"==typeof a.longitude?a.longitude:null,timezone:String(a.timezone??"").slice(0,100),isp:String(a.org??"").slice(0,200),source:"ipapi.co"}}}catch{}try{let c=await fetch(`http://ip-api.com/json/${encodeURIComponent(a)}?fields=status,country,regionName,city,lat,lon,isp,timezone,mobile,proxy`,{signal:AbortSignal.timeout(2500)});if(c.ok){let a=await c.json();if(a&&"success"===a.status)return{...b,country:String(a.country??"").slice(0,100),region:String(a.regionName??"").slice(0,100),city:String(a.city??"").slice(0,100),latitude:"number"==typeof a.lat?a.lat:null,longitude:"number"==typeof a.lon?a.lon:null,timezone:String(a.timezone??"").slice(0,100),isp:String(a.isp??"").slice(0,200),connectionType:!0===a.mobile?"Mobile":!1===a.mobile?"Broadband":"",isProxy:"boolean"==typeof a.proxy?a.proxy:null,source:"ip-api.com"}}}catch{}return null}async function l(a,b){try{let c,d,h,l,m,n,o,p,q,r,s,t,u,v;await i();let w=await (0,f.d)(),x=j((0,g.Nr)(a)),y=(a.get("x-forwarded-for")??"").split(",").map(a=>j(a)).filter(a=>a&&"unknown"!==a).join(", ").slice(0,500),z=(a.get("user-agent")??"").slice(0,1e3),A=(c=z||"",d="Unknown",h="",(l=(a,b)=>{let e=a.exec(c);return!!e&&(d=b,h=e[1],!0)})(/Edg\/([\d.]+)/,"Edge")||l(/SamsungBrowser\/([\d.]+)/,"Samsung Internet")||l(/Firefox\/([\d.]+)/,"Firefox")||l(/Chrome\/([\d.]+)/,"Chrome")||l(/Version\/([\d.]+).*Safari/,"Safari"),m="Unknown",n="",o=/Windows NT ([\d.]+)/.exec(c),p=/Android ([\d.]+)/.exec(c),q=/(?:iPhone|iPad|iPod).*OS ([\d_]+)/.exec(c),r=/Mac OS X ([\d_]+)/.exec(c),o?(m="Windows",n="10.0"===o[1]?"10/11":o[1]):p?(m="Android",n=p[1]):q?(m="iOS",n=q[1].replace(/_/g,".")):r?(m="macOS",n=r[1].replace(/_/g,".")):/Linux/.test(c)&&(m="Linux"),s=/iPad|Tablet/i.test(c)?"Tablet":/Mobile|Android.*Mobile|iPhone/i.test(c)?"Mobile":"Desktop",t=/Android[^;]*;\s*([^;)]+)\)/.exec(c)?.[1]?.trim().slice(0,150)||(/iPhone/.test(c)?"iPhone":/iPad/.test(c)?"iPad":""),{browser:d,browserVersion:h,osName:m,osVersion:n,deviceType:s,deviceModel:t}),B=(a.get("sec-ch-ua-model")??"").replace(/^"|"$/g,"").trim();B&&(A.deviceModel=B.slice(0,150));let C=(a.get("sec-ch-ua-platform-version")??"").replace(/^"|"$/g,"").trim();C&&(A.osVersion=C.slice(0,40));let D=`${A.browser}|${A.osName}|${A.deviceType}`.slice(0,200),E=(a=>{if(!a||"unknown"===a||"::1"===a||a.startsWith("127.")||a.startsWith("10.")||a.startsWith("192.168.")||a.startsWith("169.254."))return!0;let b=/^172\.(\d+)\./.exec(a);return!!(b&&Number(b[1])>=16&&31>=Number(b[1]))||a.toLowerCase().startsWith("fc")||a.toLowerCase().startsWith("fd")||a.toLowerCase().startsWith("fe80")})(x)?null:await k(x),F=!1,G=!1;if(b.success)try{let a=(await w.request().input("ln",e().NVarChar(100),b.loginName).input("dk",e().NVarChar(200),D).input("city",e().NVarChar(100),E?.city??"").query(`SELECT
       (SELECT COUNT(*) FROM dbo.Tbl_UserLoginAudit WHERE LoginName=@ln AND Success=1) AS TotalPrev,
       (SELECT COUNT(*) FROM dbo.Tbl_UserLoginAudit WHERE LoginName=@ln AND Success=1 AND DeviceKey=@dk) AS SameDevice,
       (SELECT COUNT(*) FROM dbo.Tbl_UserLoginAudit WHERE LoginName=@ln AND Success=1 AND ISNULL(GeoCity,'')=@city) AS SameCity`)).recordset[0];a&&Number(a.TotalPrev)>0&&(F=0===Number(a.SameDevice),G=!!E?.city&&0===Number(a.SameCity))}catch{}let H=w.request();H.input("at",e().VarChar(19),(u=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Colombo",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit",hour12:!1}).formatToParts(new Date),v=a=>u.find(b=>b.type===a)?.value??"00",`${v("year")}-${v("month")}-${v("day")} ${v("hour")}:${v("minute")}:${v("second")}`)),H.input("uid",e().NVarChar(50),b.userId??""),H.input("ln",e().NVarChar(100),b.loginName.slice(0,100)),H.input("un",e().NVarChar(200),b.userName??""),H.input("ok",e().Bit,+!!b.success),H.input("fr",e().NVarChar(200),b.success?"":(b.failReason??"Failed").slice(0,200)),H.input("ip",e().NVarChar(45),x.slice(0,45)),H.input("ff",e().NVarChar(500),y),H.input("gc",e().NVarChar(100),E?.country??""),H.input("gr",e().NVarChar(100),E?.region??""),H.input("gcity",e().NVarChar(100),E?.city??""),H.input("gla",e().Decimal(9,6),E?.latitude??0),H.input("glo",e().Decimal(9,6),E?.longitude??0),H.input("gtz",e().NVarChar(100),E?.timezone??""),H.input("isp",e().NVarChar(200),E?.isp??""),H.input("ct",e().NVarChar(50),E?.connectionType??""),H.input("vpn",e().Bit,+!!E?.isProxy),H.input("dt",e().NVarChar(30),A.deviceType),H.input("dm",e().NVarChar(150),A.deviceModel),H.input("br",e().NVarChar(80),A.browser),H.input("bv",e().NVarChar(40),A.browserVersion),H.input("os",e().NVarChar(80),A.osName),H.input("ov",e().NVarChar(40),A.osVersion),H.input("al",e().NVarChar(100),(a.get("accept-language")??"").slice(0,100));let I=["sec-ch-ua","sec-ch-ua-mobile","sec-ch-ua-platform","sec-ch-ua-model"].map(b=>{let c=a.get(b);return c?`${b}: ${c}`:null}).filter(Boolean).join("; ").slice(0,500);H.input("ch",e().NVarChar(500),I),H.input("ua",e().NVarChar(1e3),z),H.input("dk",e().NVarChar(200),D),H.input("loc",e().NVarChar(20),b.locationCode??""),H.input("sr",e().NVarChar(64),b.sessionRef??""),H.input("nd",e().Bit,+!!F),H.input("nl",e().Bit,+!!G),H.input("gsrc",e().NVarChar(50),E?.source??""),await H.query(`INSERT INTO dbo.Tbl_UserLoginAudit
   (LoginAt,UserId,LoginName,UserName,Success,FailReason,IpAddress,ForwardedFor,GeoCountry,GeoRegion,GeoCity,GeoLatitude,GeoLongitude,GeoTimezone,Isp,ConnectionType,IsVpnOrProxy,DeviceType,DeviceModel,Browser,BrowserVersion,OsName,OsVersion,AcceptLanguage,ClientHints,UserAgent,DeviceKey,LocationCode,SessionRef,IsNewDevice,IsNewLocation,GeoSource)
   VALUES (@at,@uid,@ln,@un,@ok,@fr,@ip,@ff,@gc,@gr,@gcity,@gla,@glo,@gtz,@isp,@ct,@vpn,@dt,@dm,@br,@bv,@os,@ov,@al,@ch,@ua,@dk,@loc,@sr,@nd,@nl,@gsrc)`)}catch(a){console.warn("Login audit capture failed:",a instanceof Error?a.name:"unknown")}}}};