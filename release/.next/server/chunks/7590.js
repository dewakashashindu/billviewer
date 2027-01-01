"use strict";exports.id=7590,exports.ids=[7590],exports.modules={57590:(a,b,c)=>{c.d(b,{pj:()=>E,NQ:()=>O,KO:()=>K,r:()=>P,Ah:()=>C,v2:()=>y,oz:()=>A});var d=c(51084),e=c.n(d),f=c(8216),g=c(74075),h=c.n(g);let i=(()=>{let a=new Int32Array(256);for(let b=0;b<256;b++){let c=b;for(let a=0;a<8;a++)c=1&c?0xedb88320^c>>>1:c>>>1;a[b]=c}return a})();function j(a,b){let c=Buffer.alloc(4);c.writeUInt32BE(b.length,0);let d=Buffer.concat([Buffer.from(a,"ascii"),b]),e=Buffer.alloc(4);return e.writeUInt32BE(function(a){let b=0xffffffff;for(let c=0;c<a.length;c++)b=i[(b^a[c])&255]^b>>>8;return(0xffffffff^b)>>>0}(d),0),Buffer.concat([c,d,e])}function k(a,b){if(a.length<40)throw Error("short DIB header");let c=a.readUInt32LE(0);if(c<40||c>a.length)throw Error("unsupported DIB header");let d=a.readInt32LE(4),e=a.readInt32LE(8),f=Math.abs(e),g=b?f/2:f,i=a.readUInt16LE(14),k=a.readUInt32LE(16);if(d<=0||!Number.isInteger(g)||g<=0||d*g>2e7)throw Error("invalid DIB dimensions");if(0!==k)throw Error("compressed DIB not supported");if(24!==i&&32!==i)throw Error(`unsupported DIB bit depth ${i}`);let l=4*Math.floor((d*i+31)/32),m=l*g;if(c+m>a.length)throw Error("truncated DIB pixels");let n=Buffer.alloc(d*g*4),o=e<0,p=!1;for(let b=0;b<g;b++){let e=c+(o?b:g-1-b)*l;for(let c=0;c<d;c++){let f=e+i/8*c,g=(b*d+c)*4;n[g]=a[f+2],n[g+1]=a[f+1],n[g+2]=a[f];let h=32===i?a[f+3]:255;n[g+3]=h,32===i&&h>0&&(p=!0)}}if(32!==i||p||n.forEach((a,b)=>{b%4==3&&(n[b]=255)}),b&&!p){let b=4*Math.floor((d+31)/32),e=c+m;if(e+b*g<=a.length)for(let c=0;c<g;c++){let f=o?c:g-1-c;for(let g=0;g<d;g++){let h=(a[e+f*b+Math.floor(g/8)]&128>>g%8)!=0;n[(c*d+g)*4+3]=255*!h}}}return function(a,b,c){let d=Buffer.from([137,80,78,71,13,10,26,10]),e=Buffer.alloc(13);e.writeUInt32BE(a,0),e.writeUInt32BE(b,4),e[8]=8,e[9]=6;let f=Buffer.alloc(b*(1+4*a));for(let d=0;d<b;d++){let b=d*(1+4*a);f[b]=0,c.copy(f,b+1,d*a*4,(d+1)*a*4)}return Buffer.concat([d,j("IHDR",e),j("IDAT",h().deflateSync(f,{level:6})),j("IEND",Buffer.alloc(0))])}(d,g,n)}var l=c(73484),m=c(62195);let n=a=>null==a?"":String(a).trim(),o=a=>{let b=Number(a);return Number.isFinite(b)?b:0},p=null;async function q(a){if(p)return p;let b=await a.request().query(`
    SELECT TABLE_NAME AS t, COLUMN_NAME AS c
    FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = 'dbo'
      AND TABLE_NAME IN ('Tbl_MenuItems', 'Vw_MenuAssignment');
  `),c=new Set,d=new Set;for(let a of b.recordset)("Tbl_MenuItems"===n(a.t)?c:d).add(n(a.c).toLowerCase());let e=a=>c.has(a.toLowerCase())?"m":d.has(a.toLowerCase())?"a":null,f=c.has("itempic")?{source:"m",name:"ItemPic"}:c.has("itempicmob")?{source:"m",name:"ItemPicMob"}:d.has("itempic")?{source:"a",name:"ItemPic"}:d.has("itempicmob")?{source:"a",name:"ItemPicMob"}:null;return console.log("Menu columns resolved:",p={description:e("DisplayItemDes"),notAvailable:e("ItemNotAvailable"),picture:f,askForPrice:e("AskForPrice"),setMenu:e("SetMenu"),comboItem:e("ComboItem"),comboTypeCode:e("ComboTypeCode"),fastMoving:d.has("fastmoving")?"a":null,costPrice:e("CostPrice"),kotBot:e("KOTBOT"),discountedItem:e("DiscountedItem"),itemDiscountPercentage:e("ItemDiscountPercentage"),otherVatCalItem:e("OtherVATCalItem"),exclSerChg:e("ExclSerChg")}),p}let r=(a,b)=>a?`${a}.[${b}]`:null,s=a=>a?`${a.source}.[${a.name}]`:null,t=new Map([["TBL_HOLDUPSCLOUDTEMPQR",{LOCCODE:10,TABELNO:10,ORDERNO:10,USERID:10,USERNAME:50,AOR:1,ITEMCODE:10,ITEMREMARKS:500,TABELGRPID:10,MGRID:10,ORDERTYPE:5,VOIDREMARK:200,INVOICENO:50,CUSNAME:200,CUSCODE:10}]]),u=new Set,v=new Map;async function w(a,b){let c=b.filter(a=>!u.has(a.toUpperCase()));if(c.length)try{let b=a.request(),d=c.map((a,b)=>`@t${b}`).join(", ");c.forEach((a,c)=>b.input(`t${c}`,e().VarChar(128),a));let f=await b.query(`
      SELECT UPPER(TABLE_NAME) AS TableName,
             UPPER(COLUMN_NAME) AS ColumnName,
             CHARACTER_MAXIMUM_LENGTH AS MaxLen
      FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_NAME IN (${d})
        AND CHARACTER_MAXIMUM_LENGTH IS NOT NULL;
    `);for(let a of c){let b=a.toUpperCase();u.add(b),t.has(b)||t.set(b,{})}for(let a of f.recordset){let b=String(a.TableName).toUpperCase(),c=String(a.ColumnName),d=c.toUpperCase(),e=t.get(b)??{};e[d]=Number(a.MaxLen),t.set(b,e);let f=v.get(b)??new Map;f.set(d,c),v.set(b,f)}}catch(a){for(let b of(console.error("Could not read column sizes (using fallback defaults):",a),c)){let a=b.toUpperCase();u.add(a),t.has(a)||t.set(a,{})}}}let x=[["CFR1","Chicken Fried Rice",1600,"Food","Mains","Rice","Wok-tossed rice, chicken, egg, vegetables",1],["KOT1","Chicken Kottu Roti",1750,"Food","Mains","Roti","Chopped godamba roti, chicken, leeks, egg",2],["NAS1","Nasi Goreng",1850,"Food","Mains","Rice","Indonesian fried rice, satay, fried egg",3],["SEA1","Grilled Seafood Platter",3900,"Food","Mains","Seafood","Fish, prawns, cuttlefish, garlic butter",4],["DEV1","Devilled Chicken",2200,"Food","Starters","Hot","Wok devilled chicken with capsicum and onion",5],["SOU1","Hot Butter Cuttlefish",2100,"Food","Starters","Hot","Crisp cuttlefish in hot butter sauce",6],["SAL1","Mirissa Beach Salad",1200,"Food","Starters","Fresh","Garden greens, grilled prawns, lime dressing",7],["BIR1","Chicken Biriyani",1950,"Food","Mains","Rice","Fragrant biriyani rice, raita, Malay pickle",8],["JUI1","Fresh Lime Juice",650,"Beverage","Drinks","Juice","Hand-pressed lime, mint",9],["JUI2","King Coconut",500,"Beverage","Drinks","Juice","Chilled thambili",10],["COF1","Iced Coffee",800,"Beverage","Drinks","Coffee","Cold brew, condensed milk",11],["DES1","Watalappan",700,"Dessert","Desserts","Local","Coconut jaggery pudding",12],["DES2","Chocolate Biscuit Pudding",750,"Dessert","Desserts","Local","Classic Sri Lankan biscuit pudding",13]].map(([a,b,c,d,e,f,g,h])=>({id:String(a),name:String(b),price:Number(c),categoryId:String(d),groupId:String(e),groupName:String(e),subGroupId:String(f),subGroupName:String(f),description:String(g),available:!0,imageUrl:null,groupOrder:Number(h),listOrder:Number(h)}));async function y(a,b){let c=Math.min(100,Math.max(1,Math.floor(a)||50));if(!(0,f.P)()){let a,d,e,f;return a=[...x].sort((a,b)=>a.id.localeCompare(b.id)),d=b?a.findIndex(a=>a.id>b):0,{items:f=(e=a.slice(d<0?a.length:d)).slice(0,c),limit:c,hasMore:e.length>c,nextCursor:f.length?f[f.length-1].id:null,source:"mock"}}let d=await (0,f.d)(),g=await q(d),h=r(g.description,"DisplayItemDes"),i=r(g.notAvailable,"ItemNotAvailable"),j=s(g.picture),k=d.request();k.input("limit",e().Int,c+1),k.input("after",e().VarChar(50),b||"");let l=(await k.query(`
    SELECT TOP (@limit)
      a.MenuItemCode, a.MenuItmDes, a.SalesPrice, a.Category,
      a.Level1, a.Level2, a.L1Des, a.L2Des,
      a.L1LitingOrder, a.LISTINGORDER,
      ${h?`${h} AS DisplayItemDes`:"CAST('' AS NVARCHAR(500)) AS DisplayItemDes"},
      ${i?`ISNULL(${i}, 0) AS ItemNotAvailable`:"0 AS ItemNotAvailable"},
      ${j?`CASE WHEN ${j} IS NOT NULL AND DATALENGTH(${j}) > 0 THEN 1 ELSE 0 END`:"0"} AS HasImage
    FROM dbo.Vw_MenuAssignment AS a WITH (NOLOCK)
    INNER JOIN dbo.Tbl_MenuItems AS m WITH (NOLOCK)
      ON m.MenuItmId = a.MenuItemCode
    WHERE a.DisplayInFront = '1'
      AND a.MenuAssiEnable = '1'
      AND a.MenuItemEnable = '1'
      ${i?`AND ISNULL(${i}, 0) = 0`:""}
      AND a.MenuItemCode > @after
    ORDER BY a.MenuItemCode;
  `)).recordset,m=l.length>c,p=l.slice(0,c).map(a=>{let b=n(a.MenuItemCode);return{id:b,name:n(a.MenuItmDes),price:o(a.SalesPrice),categoryId:n(a.Category),groupId:n(a.Level1),groupName:n(a.L1Des)||n(a.Level1),subGroupId:n(a.Level2),subGroupName:n(a.L2Des)||n(a.Level2),description:n(a.DisplayItemDes),available:1!==o(a.ItemNotAvailable),imageUrl:o(a.HasImage)?`/api/menu/image/${encodeURIComponent(b)}`:null,groupOrder:o(a.L1LitingOrder),listOrder:o(a.LISTINGORDER)}});return{items:p,limit:c,hasMore:m,nextCursor:p.length?p[p.length-1].id:null,source:"database"}}let z=a=>!0===a||("number"==typeof a?0!==a:["1","Y","YES","TRUE","T"].includes(n(a).toUpperCase()));async function A(){if(!(0,f.P)())throw Error("POS_MENU_DB_UNAVAILABLE");let a=await (0,f.d)(),b=await q(a),c=r(b.description,"DisplayItemDes"),d=r(b.notAvailable,"ItemNotAvailable"),e=s(b.picture),g=r(b.askForPrice,"AskForPrice"),h=r(b.setMenu,"SetMenu"),i=r(b.comboItem,"ComboItem"),j=r(b.comboTypeCode,"ComboTypeCode"),k=r(b.fastMoving,"FastMoving"),l=r(b.costPrice,"CostPrice"),m=r(b.kotBot,"KOTBOT"),p=r(b.discountedItem,"DiscountedItem"),t=r(b.itemDiscountPercentage,"ItemDiscountPercentage"),u=r(b.otherVatCalItem,"OtherVATCalItem"),v=r(b.exclSerChg,"ExclSerChg");return(await a.request().query(`
    SELECT
      LTRIM(RTRIM(a.MenuItemCode)) AS MenuItemCode,
      COALESCE(
        ${c?`NULLIF(LTRIM(RTRIM(${c})), '')`:"NULL"},
        NULLIF(LTRIM(RTRIM(a.MenuItmDes)), ''),
        LTRIM(RTRIM(a.MenuItemCode))
      ) AS DisplayName,
      ${c?`${c}`:"CAST('' AS nvarchar(500))"} AS DisplayItemDes,
      a.SalesPrice,
      ${l||"CAST(0 AS float)"} AS CostPrice,
      ${m?`LTRIM(RTRIM(${m}))`:"CAST('K' AS char(2))"} AS KOTBOT,
      ${p?`ISNULL(${p}, 0)`:"CAST(0 AS bit)"} AS DiscountedItem,
      ${t?`ISNULL(${t}, 0)`:"CAST(0 AS float)"} AS ItemDiscountPercentage,
      ${u?`ISNULL(${u}, 0)`:"CAST(0 AS bit)"} AS OtherVATCalItem,
      ${v?`ISNULL(${v}, 0)`:"CAST(0 AS bit)"} AS ExclSerChg,
      a.Category,
      ${k?`CASE WHEN ${k} = 1 THEN 1 ELSE 0 END`:"CAST(0 AS int)"} AS FastMoving,
      a.Level1, a.Level2, a.Level3, a.Level4, a.Level5, a.Level6, a.Level7,
      a.L1Des, a.L2Des, a.L3Des, a.L4Des, a.L5Des, a.L6Des, a.L7Des,
      a.L1LitingOrder,
      a.LISTINGORDER,
      ${g?`${g}`:"CAST(0 AS int)"} AS AskForPrice,
      ${h?`${h}`:"CAST(0 AS int)"} AS SetMenu,
      ${i?`${i}`:"CAST(0 AS int)"} AS ComboItem,
      ${j?`${j}`:"CAST('' AS nvarchar(50))"} AS ComboTypeCode,
      ${d?`${d}`:"CAST(0 AS int)"} AS ItemNotAvailable,
      ${e?`CASE WHEN ${e} IS NOT NULL AND DATALENGTH(${e}) > 0 THEN 1 ELSE 0 END`:"CAST(0 AS int)"} AS HasImage
    FROM dbo.Vw_MenuAssignment AS a
    INNER JOIN dbo.Tbl_MenuItems AS m
      ON LTRIM(RTRIM(m.MenuItmId)) = LTRIM(RTRIM(a.MenuItemCode))
    WHERE a.DisplayInFront = '1'
      AND a.MenuAssiEnable = '1'
      AND a.MenuItemEnable = '1'
      ${d?`AND ISNULL(${d}, 0) = 0`:""}
      AND (
        NULLIF(LTRIM(RTRIM(ISNULL(a.Level1, ''))), '') IS NULL
        OR EXISTS (SELECT 1 FROM dbo.Tbl_MenuLevel1 l1 WHERE LTRIM(RTRIM(l1.LevelID)) = LTRIM(RTRIM(a.Level1)) AND l1.Enable = 1)
      )
      AND (
        NULLIF(LTRIM(RTRIM(ISNULL(a.Level2, ''))), '') IS NULL
        OR EXISTS (SELECT 1 FROM dbo.Tbl_MenuLevel2 l2 WHERE LTRIM(RTRIM(l2.LevelID)) = LTRIM(RTRIM(a.Level2)) AND l2.Enable = 1)
      )
      AND (
        NULLIF(LTRIM(RTRIM(ISNULL(a.Level3, ''))), '') IS NULL
        OR EXISTS (SELECT 1 FROM dbo.Tbl_MenuLevel3 l3 WHERE LTRIM(RTRIM(l3.LevelID)) = LTRIM(RTRIM(a.Level3)) AND l3.Enable = 1)
      )
      AND (
        NULLIF(LTRIM(RTRIM(ISNULL(a.Level4, ''))), '') IS NULL
        OR EXISTS (SELECT 1 FROM dbo.Tbl_MenuLevel4 l4 WHERE LTRIM(RTRIM(l4.LevelID)) = LTRIM(RTRIM(a.Level4)) AND l4.Enable = 1)
      )
      AND (
        NULLIF(LTRIM(RTRIM(ISNULL(a.Level5, ''))), '') IS NULL
        OR EXISTS (SELECT 1 FROM dbo.Tbl_MenuLevel5 l5 WHERE LTRIM(RTRIM(l5.LevelID)) = LTRIM(RTRIM(a.Level5)) AND l5.Enable = 1)
      )
      AND (
        NULLIF(LTRIM(RTRIM(ISNULL(a.Level6, ''))), '') IS NULL
        OR EXISTS (SELECT 1 FROM dbo.Tbl_MenuLevel6 l6 WHERE LTRIM(RTRIM(l6.LevelID)) = LTRIM(RTRIM(a.Level6)) AND l6.Enable = 1)
      )
      AND (
        NULLIF(LTRIM(RTRIM(ISNULL(a.Level7, ''))), '') IS NULL
        OR EXISTS (SELECT 1 FROM dbo.Tbl_MenuLevel7 l7 WHERE LTRIM(RTRIM(l7.LevelID)) = LTRIM(RTRIM(a.Level7)) AND l7.Enable = 1)
      )
    ORDER BY a.Category, a.L1LitingOrder, a.LISTINGORDER, a.MenuItemCode;
  `)).recordset.map(a=>{let b=n(a.MenuItemCode),c=[];for(let b=1;b<=7;b+=1){let d=n(a[`Level${b}`]);d&&c.push({level:b,id:d,name:n(a[`L${b}Des`])||d,order:1===b?o(a.L1LitingOrder):0})}return{id:b,name:n(a.DisplayName)||b,price:o(a.SalesPrice),cost:o(a.CostPrice),kotBot:"B"===n(a.KOTBOT).toUpperCase()?"B":"K",discountedItem:z(a.DiscountedItem),itemDiscountPercentage:Math.min(100,Math.max(0,o(a.ItemDiscountPercentage))),otherVatCalItem:z(a.OtherVATCalItem),exclSerChg:z(a.ExclSerChg),category:n(a.Category)||"Other",levels:c,description:n(a.DisplayItemDes),available:!z(a.ItemNotAvailable),fastMoving:z(a.FastMoving),imageUrl:z(a.HasImage)?`/api/menu/image/${encodeURIComponent(b)}`:null,listOrder:o(a.LISTINGORDER),askForPrice:z(a.AskForPrice),setMenu:z(a.SetMenu),comboItem:z(a.ComboItem),comboTypeCode:n(a.ComboTypeCode)}})}function B(a){return!!(a.length>=8&&137===a[0]&&80===a[1]||a.length>=3&&255===a[0]&&216===a[1]||a.length>=6&&a.subarray(0,6).toString("ascii").startsWith("GIF"))||a.length>=2&&66===a[0]&&77===a[1]||a.length>=12&&"RIFF"===a.subarray(0,4).toString("ascii")&&"WEBP"===a.subarray(8,12).toString("ascii")||a.length>=4&&0===a.readUInt16LE(0)&&1===a.readUInt16LE(2)||a.length>=40&&[40,52,56,108,124].includes(a.readUInt32LE(0))&&a.readInt32LE(4)>0&&0!==a.readInt32LE(8)}async function C(a){var b;let c;if(!(0,f.P)())return null;let d=await (0,f.d)(),g=(await q(d)).picture;if(!g)return null;let h=d.request();h.input("code",e().VarChar(50),a.trim());let i=`[${g.name}]`,j=await h.query("a"===g.source?`SELECT TOP (1) ${i} AS ItemPicture
         FROM dbo.Vw_MenuAssignment WITH (NOLOCK)
         WHERE LTRIM(RTRIM(MenuItemCode)) = @code
           AND ${i} IS NOT NULL AND DATALENGTH(${i}) > 0;`:`SELECT TOP (1) m.${i} AS ItemPicture
         FROM dbo.Tbl_MenuItems AS m WITH (NOLOCK)
         WHERE LTRIM(RTRIM(m.MenuItmId)) = @code
           AND m.${i} IS NOT NULL AND DATALENGTH(m.${i}) > 0;`),l=(b=j.recordset[0]?.ItemPicture,c=a=>{let b=a.trim(),c=b.toLowerCase(),d="";if(c.startsWith("data:image/")){let a=b.indexOf(",");a>0&&b.slice(0,a).toLowerCase().endsWith(";base64")&&(d=b.slice(a+1))}if(d){let a=Buffer.from(d.replace(/[ \t\r\n]/g,""),"base64");return B(a)?a:null}if(c.startsWith("0x")){let a=b.slice(2);if(a.length>=8&&a.length%2==0&&[...a].every(a=>/[a-f0-9]/i.test(a))){let b=Buffer.from(a,"hex");if(B(b))return b}}let e=b.replace(/[ \t\r\n]/g,"");if(e.length>=16&&[...e].every(a=>/[a-z0-9+=]/i.test(a)||"/"===a)){let a=Buffer.from(e,"base64");if(B(a))return a}return null},Buffer.isBuffer(b)?B(b)?Buffer.from(b):c(b.toString("utf8")):b instanceof Uint8Array||b instanceof ArrayBuffer?Buffer.from(b):"string"==typeof b?c(b):null);if(!l?.length)return null;try{if(l.length>=8&&137===l[0]&&80===l[1])return{body:l,contentType:"image/png"};if(l.length>=3&&255===l[0]&&216===l[1])return{body:l,contentType:"image/jpeg"};if(l.length>=6&&l.subarray(0,6).toString("ascii").startsWith("GIF"))return{body:l,contentType:"image/gif"};if(l.length>=2&&66===l[0]&&77===l[1])return{body:l,contentType:"image/bmp"};if(l.length>=12&&"RIFF"===l.subarray(0,4).toString("ascii")&&"WEBP"===l.subarray(8,12).toString("ascii"))return{body:l,contentType:"image/webp"};if(l.length>=6&&0===l.readUInt16LE(0)&&1===l.readUInt16LE(2))return{body:function(a){if(1>a.readUInt16LE(4))throw Error("empty ICO");let b=a.readUInt32LE(14),c=a.readUInt32LE(18),d=a.subarray(c,c+b);return d.length>=8&&137===d[0]&&80===d[1]?Buffer.from(d):k(d,!0)}(l),contentType:"image/png"};if(l.length>=40&&[40,52,56,108,124].includes(l.readUInt32LE(0)))return{body:k(l,!1),contentType:"image/png"};throw Error("Unsupported ItemPic image format")}catch(b){return console.error(`Could not decode ${g.name} for ${a}:`,b),null}}let D=a=>String(a??"").trim().toUpperCase()===l.Vd;class E extends Error{constructor(a,b=400){super(a),this.status=b}}function F(){let a=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Colombo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date);return{ymd:a,date:new Date(`${a}T00:00:00Z`)}}let G=null;async function H(a){if(G)return G;try{let b=await a.request().query(`
      SELECT
        COLUMN_NAME AS c,
        LOWER(DATA_TYPE) AS dt,
        IS_NULLABLE AS nul,
        COLUMN_DEFAULT AS def,
        COLUMNPROPERTY(OBJECT_ID(TABLE_SCHEMA + '.' + TABLE_NAME), COLUMN_NAME, 'IsIdentity') AS isId
      FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_NAME = 'Tbl_Serials';
    `),c=new Map;for(let a of b.recordset){let b=n(a.c);b&&c.set(b.toUpperCase(),{name:b,dataType:n(a.dt),nullable:"YES"===n(a.nul).toUpperCase(),hasDefault:null!=a.def,isId:1===Number(a.isId)})}if(0===c.size){let b=await a.request().query("SELECT TOP 1 * FROM Tbl_Serials WITH (NOLOCK);").catch(()=>null),d=b?.recordset?.[0];if(d)for(let a of Object.keys(d))c.set(a.toUpperCase(),{name:a,dataType:"number"==typeof d[a]?"int":"varchar",nullable:!0,hasDefault:!0,isId:!1})}let d=a=>{for(let b of a){let a=c.get(b.toUpperCase());if(a)return a.name}return null},e=d(["SeriCode","SerialCode","Code"])??"SeriCode",f=d(["SeriNo","SerialNo","CurrNo","NextNo"])??"SeriNo",g=d(["SeriDate","SerialDate","TxnDate"]),h=d(["LocCode","LocationCode"]),i=new Set([e,f,g,h].filter(a=>!!a).map(a=>a.toUpperCase())),j=[];for(let[a,b]of c)i.has(a)||b.isId||b.nullable||b.hasDefault||j.push(b);return G={codeCol:e,noCol:f,dateCol:g,locCol:h,requiredExtras:j}}catch(a){return console.warn("Could not inspect Tbl_Serials schema, using minimal columns:",a),{codeCol:"SeriCode",noCol:"SeriNo",dateCol:null,locCol:null,requiredExtras:[]}}}async function I(a,b,c={}){let d=await H(a),{ymd:f,date:g}=F(),h=n(c.locCode),i=[`[${d.noCol}] AS SeriNo`,d.dateCol?`[${d.dateCol}] AS SeriDate`:null,d.locCol?`LTRIM(RTRIM(CAST([${d.locCol}] AS VARCHAR(50)))) AS RowLoc`:null].filter(Boolean).join(", "),j=a.request();j.input("code",e().VarChar(20),b),d.locCol&&h&&j.input("loc",e().VarChar(20),h);let k=await j.query(`
    SELECT ${i}
    FROM dbo.Tbl_Serials WITH (UPDLOCK, HOLDLOCK)
    WHERE LTRIM(RTRIM(CAST([${d.codeCol}] AS VARCHAR(50)))) = @code
    ${d.locCol&&h?`ORDER BY CASE WHEN LTRIM(RTRIM(CAST([${d.locCol}] AS VARCHAR(50)))) = @loc THEN 0 ELSE 1 END`:""};
  `),l=1;if(k.recordset.length){let h=k.recordset[0];if(c.dailyReset&&d.dateCol){let a=h.SeriDate?new Date(h.SeriDate):null;l=null==a||Number.isNaN(a.getTime())||new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Colombo"}).format(a)!==f?1:o(h.SeriNo)+1}else l=o(h.SeriNo)+1;let i=a.request();i.input("code",e().VarChar(20),b),i.input("seq",e().Int,l);let j=[`[${d.noCol}] = @seq`];d.dateCol&&(i.input("date",e().DateTime,g),j.push(`[${d.dateCol}] = @date`));let m="";d.locCol&&void 0!==h.RowLoc&&(i.input("rowLoc",e().VarChar(50),n(h.RowLoc)),m=` AND LTRIM(RTRIM(ISNULL(CAST([${d.locCol}] AS VARCHAR(50)), ''))) = @rowLoc`),await i.query(`
      UPDATE dbo.Tbl_Serials
      SET ${j.join(", ")}
      WHERE LTRIM(RTRIM(CAST([${d.codeCol}] AS VARCHAR(50)))) = @code${m};
    `)}else{let c=a.request(),f=[`[${d.codeCol}]`,`[${d.noCol}]`],i=["@code","@seq"];c.input("code",e().VarChar(20),b),c.input("seq",e().Int,1),d.dateCol&&(f.push(`[${d.dateCol}]`),i.push("@date"),c.input("date",e().DateTime,g)),d.locCol&&(f.push(`[${d.locCol}]`),i.push("@loc"),c.input("loc",e().VarChar(20),h)),d.requiredExtras.forEach((a,b)=>{let d=`ex${b}`;f.push(`[${a.name}]`),i.push(`@${d}`),a.dataType.includes("date")||a.dataType.includes("time")?c.input(d,e().DateTime,g):a.dataType.includes("int")||a.dataType.includes("float")||a.dataType.includes("decimal")||a.dataType.includes("numeric")||a.dataType.includes("money")||"bit"===a.dataType?c.input(d,e().Int,0):c.input(d,e().VarChar(20),"")}),await c.query(`
      INSERT INTO dbo.Tbl_Serials (${f.join(", ")})
      VALUES (${i.join(", ")});
    `)}return l}async function J(a,b=50,c=""){let{ymd:d}=F(),e=await I(a,"INV",{dailyReset:!0,locCode:c}),f=d.replaceAll("-",""),g=String(e).padStart(3,"0"),h=[`INV-${f}-${g}`,`INV-${f.slice(2)}-${g}`,`INV-${f.slice(4)}-${g}`,`INV-${g}`,g];return h.find(a=>a.length<=b)??h[h.length-1]}async function K(a,b=10,c=""){let d=await I(a,"TA",{dailyReset:!1,locCode:c}),e=[`TA-${String(d).padStart(4,"0")}`,`TA-${String(d).padStart(3,"0")}`,`T${String(d).padStart(3,"0")}`,String(d)];return e.find(a=>a.length<=b)??e[e.length-1]}async function L(a,b=10,c=""){let d=String(await I(a,"ODN",{dailyReset:!1,locCode:c}));return d.length<=b?d:d.slice(-b)}async function M(a,b){let c=n(b);if(!c)return!0;let d=/^INV-(\d{4})(\d{2})(\d{2})-/i.exec(c);if(d){let a=Date.parse(`${d[1]}-${d[2]}-${d[3]}T23:59:59+05:30`);if(Number.isFinite(a)&&Date.now()-a>=36e5)return!0}try{let b=a.request();b.input("inv",e().VarChar(50),c);let d=await b.query(`
      SELECT TOP 1
        CASE
          WHEN ISNULL(IsPaid, 0) = 1 THEN 1
          WHEN TxnDateTime < DATEADD(MINUTE, -60, DATEADD(MINUTE, 330, GETUTCDATE())) THEN 1
          ELSE 0
        END AS ExpiredOrPaid
      FROM dbo.Tbl_HoldUpsCloudTempQR WITH (NOLOCK)
      WHERE LTRIM(RTRIM(InvoiceNo)) = @inv
      ORDER BY TxnDateTime ASC;
    `);if(d.recordset.length&&1===Number(d.recordset[0].ExpiredOrPaid))return!0}catch{}try{let b=a.request();b.input("inv",e().VarChar(50),c);let d=await b.query(`
      SELECT TOP 1
        CASE
          WHEN ISNULL(IsPaid, 0) = 1 THEN 1
          WHEN TxnDateTime < DATEADD(MINUTE, -60, DATEADD(MINUTE, 330, GETUTCDATE())) THEN 1
          ELSE 0
        END AS ExpiredOrPaid
      FROM dbo.Tbl_HoldUpsCloud WITH (NOLOCK)
      WHERE LTRIM(RTRIM(InvoiceNo)) = @inv
      ORDER BY TxnDateTime ASC;
    `);if(d.recordset.length&&1===Number(d.recordset[0].ExpiredOrPaid))return!0}catch{}try{let b=a.request();if(b.input("inv",e().VarChar(50),c),(await b.query(`
      SELECT TOP 1 1 AS Hit
      FROM dbo.Tbl_BillHeader WITH (NOLOCK)
      WHERE LTRIM(RTRIM(BillNo)) = @inv;
    `)).recordset.length)return!0}catch{}return!1}let N=0;async function O(a){let b=function(a){let b=n(a.tableNo);if(!b)throw new E("Table number is required. Scan the table QR code.");let c=D(b);if(!Array.isArray(a.items)||0===a.items.length)throw new E("Your cart is empty.");if(a.items.length>50)throw new E("Too many items in one order.");let d=a.items.map(a=>{let b=Math.floor(Number(a.quantity));if(!n(a.itemId))throw new E("Invalid item in cart.");if(!Number.isFinite(b)||b<1||b>99)throw new E(`Invalid quantity for ${n(a.itemId)}.`);return{itemId:n(a.itemId),quantity:b,remark:n(a.remark).slice(0,500)}}),e=Number(a.pax),f=Number.isFinite(e)&&e>=1?Math.min(50,Math.round(e)):1,g=(a,b)=>{let c=Math.floor(Number(a));return Number.isFinite(c)&&c>=0?Math.min(50,c):b},h=g(a.localPax,f),i=g(a.foreignPax,0),j=n(a.customerName).slice(0,200),k=n(a.customerPhone).slice(0,30),l=(0,m.Dc)(k).length>=9?(0,m.Dc)(k):k;if(j.length<2)throw new E("Please enter the customer name.");if(l.replace(/[^0-9]/g,"").length<9)throw new E("Please enter a valid phone number.");if(!c&&h+i<1)throw new E("Please enter the number of guests.");return{tableNo:b,tableGroup:n(a.tableGroup),locCode:n(a.locCode).slice(0,10),existingInvoiceNo:n(a.existingInvoiceNo).slice(0,50),existingTakeawayNo:n(a.existingTakeawayNo).slice(0,10),items:d,customerName:j,customerPhone:l,pax:f,localPax:c?0:h,foreignPax:c?0:i,customerCode:n(a.customerCode).slice(0,20),takeaway:c,requestId:n(a.requestId)}}(a);if(!(0,f.P)()){for(let a of b.items)if(!x.find(b=>b.id===a.itemId))throw new E(`Item not available: ${a.itemId}`);N+=1;let{ymd:a}=F(),c=b.takeaway&&!!b.existingTakeawayNo&&!!b.existingInvoiceNo,d=(b.takeaway?c:!!b.existingInvoiceNo)?b.existingInvoiceNo:`INV-${a.replaceAll("-","")}-${String(N).padStart(3,"0")}`;return{tableNo:b.takeaway?c?b.existingTakeawayNo:`TA-${String(N).padStart(4,"0")}`:b.tableNo,tableGroup:b.takeaway?"Takeaway":b.tableGroup,invoiceNo:d,orderNo:String(N),locCode:b.locCode,itemCount:b.items.reduce((a,b)=>a+b.quantity,0),source:"mock",orderType:b.takeaway?"TA":"DI"}}let c=await (0,f.d)(),d=await q(c),g=new(e()).Transaction(c);await g.begin();try{let a="Takeaway",c="",f="";if(!b.takeaway){let d=g.request();d.input("table",e().VarChar(20),b.tableNo);let f=await d.query(`
        SELECT
          LTRIM(RTRIM(TableNo)) AS TableNo,
          LTRIM(RTRIM(ISNULL(TableGroup, ''))) AS TableGroup
        FROM dbo.Tbl_Tables WITH (NOLOCK)
        WHERE LTRIM(RTRIM(TableNo)) = @table AND Enable = 1;
      `);if(!f.recordset.length)throw new E("Table not found. Please scan the QR code on your table again.",404);c=a=n(f.recordset[0].TableGroup);let h=g.request();h.input("gval",e().VarChar(50),a);let i=await h.query(`
        SELECT TOP 1 LTRIM(RTRIM(GroupID)) AS GroupID
        FROM dbo.Tbl_TableGroup WITH (NOLOCK)
        WHERE LTRIM(RTRIM(GroupID)) = @gval
           OR LTRIM(RTRIM(GroupName)) = @gval
        ORDER BY CASE WHEN LTRIM(RTRIM(GroupID)) = @gval THEN 0 ELSE 1 END;
      `);i.recordset.length&&(c=n(i.recordset[0].GroupID))}let h=[];for(let a of b.items){let b=r(d.notAvailable,"ItemNotAvailable"),c=g.request();c.input("id",e().VarChar(50),a.itemId);let f=await c.query(`
        SELECT TOP 1 a.SalesPrice
        FROM dbo.Vw_MenuAssignment AS a WITH (NOLOCK)
        INNER JOIN dbo.Tbl_MenuItems AS m WITH (NOLOCK)
          ON m.MenuItmId = a.MenuItemCode
        WHERE a.MenuItemCode = @id
          AND a.DisplayInFront = '1' AND a.MenuAssiEnable = '1' AND a.MenuItemEnable = '1'
          ${b?`AND ISNULL(${b}, 0) = 0`:""};
      `);if(!f.recordset.length)throw new E(`Item not available: ${a.itemId}`);h.push({...a,price:o(f.recordset[0].SalesPrice)})}let i="Tbl_HoldUpsCloudTempQR";await w(g,[i]);let j=(a,b,c)=>{let d=t.get(a.toUpperCase())?.[b.toUpperCase()];if(!d||d<=0||c.length<=d)return c;let e=c.slice(0,d);return console.warn(`⚠️ ${a}.${b} holds ${d} chars — value cut from "${c}" to "${e}"`),e},k=t.get(i.toUpperCase())??{},l=k.INVOICENO&&k.INVOICENO>0?k.INVOICENO:50,p=k.TABELNO&&k.TABELNO>0?k.TABELNO:10,q=k.ORDERNO&&k.ORDERNO>0?k.ORDERNO:10,s=b.tableNo;if(b.takeaway)b.existingTakeawayNo&&b.existingInvoiceNo&&(await M(g,b.existingInvoiceNo)||(s=b.existingTakeawayNo,f=b.existingInvoiceNo)),f||(s=await K(g,p,b.locCode),f=await J(g,l,b.locCode));else{let a=g.request();a.input("table",e().VarChar(20),b.tableNo),a.input("loc",e().VarChar(20),b.locCode);let c=await a.query(`
        SELECT TOP 1 LTRIM(RTRIM(InvoiceNo)) AS InvoiceNo
        FROM dbo.Tbl_HoldUpsCloudTempQR WITH (UPDLOCK, HOLDLOCK)
        WHERE LTRIM(RTRIM(TabelNo)) = @table
          AND (@loc = '' OR LTRIM(RTRIM(LocCode)) = @loc)
          AND ISNULL(IsPaid, 0) = 0
          AND TxnDateTime >= DATEADD(MINUTE, -60, DATEADD(MINUTE, 330, GETUTCDATE()))
        ORDER BY TxnDateTime DESC, RowLine DESC;
      `);if(c.recordset.length&&n(c.recordset[0].InvoiceNo)&&(f=n(c.recordset[0].InvoiceNo)),!f)try{let a=g.request();a.input("table",e().VarChar(20),b.tableNo);let c=await a.query(`
            SELECT TOP 1 LTRIM(RTRIM(InvoiceNo)) AS InvoiceNo
            FROM dbo.Tbl_HoldUpsCloud WITH (NOLOCK)
            WHERE LTRIM(RTRIM(TabelNo)) = @table
              AND ISNULL(IsPaid, 0) = 0
              AND TxnDateTime >= DATEADD(MINUTE, -60, DATEADD(MINUTE, 330, GETUTCDATE()))
            ORDER BY TxnDateTime DESC;
          `);c.recordset.length&&n(c.recordset[0].InvoiceNo)&&(f=n(c.recordset[0].InvoiceNo))}catch{}!f&&b.existingInvoiceNo&&(await M(g,b.existingInvoiceNo)||(f=b.existingInvoiceNo)),f||(f=await J(g,l,b.locCode))}let x=await L(g,q,b.locCode),y=await g.request().query(`
      SELECT ISNULL(MAX(RowLine), 0) AS MaxRowLine
      FROM dbo.Tbl_HoldUpsCloudTempQR WITH (TABLOCKX, HOLDLOCK);
    `),z=Math.floor(o(y.recordset[0]?.MaxRowLine)),A=j(i,"LocCode",b.locCode),B=j(i,"TabelNo",s),C=j(i,"OrderNo",x),D=j(i,"UserID","QR"),F=j(i,"UserName","QR"),G=j(i,"AOR","A"),H=j(i,"TabelGrpID",b.takeaway?"":c),I=j(i,"MgrID",""),N=j(i,"OrderType",b.takeaway?"TA":"DI"),O=j(i,"VoidRemark",""),P=j(i,"InvoiceNo",f),Q=j(i,"CusName",b.customerName),R="";if(b.customerPhone){let a=await (0,m.m9)(g,{locCode:b.locCode||(0,m.vl)(),phone:b.customerPhone,name:b.customerName});R=j(i,"CusCode",a.cusCode),a.created?(Q=j(i,"CusName",a.cusName),console.log(`👤 customer created: ${a.cusCode} (${b.locCode||(0,m.vl)()})`)):b.customerCode&&n(b.customerCode)!==a.cusCode&&console.warn(`⚠️ client cusCode "${b.customerCode}" ≠ master "${a.cusCode}" — master එකම ගත්තා`)}let S=b.customerPhone&&u.has(i.toUpperCase())?(0,m.J9)(v.get(i.toUpperCase()),["ContactNo","Contact_No","CusContactNo","CusTel","Mobile","Phone","TelNo"]):null,T=S?j(i,S,(0,m.Dc)(b.customerPhone)):"";for(let a of h){z+=1;let c=j(i,"ItemCode",a.itemId),d=j(i,"ItemRemarks",a.remark??""),f=g.request();f.input("locCode",e().Char(10),A),f.input("table",e().Char(10),B),f.input("orderNo",e().Char(10),C),f.input("userId",e().Char(10),D),f.input("userName",e().VarChar(50),F),f.input("aor",e().Char(1),G),f.input("item",e().Char(10),c),f.input("qty",e().Float,a.quantity),f.input("remark",e().VarChar(500),d),f.input("grp",e().Char(10),H),f.input("lpx",e().Float,b.takeaway?0:b.localPax),f.input("fpx",e().Float,b.takeaway?0:b.foreignPax),f.input("mgrId",e().Char(10),I),f.input("orderType",e().VarChar(5),N),f.input("price",e().Float,a.price),f.input("voidRemark",e().VarChar(200),O),f.input("inv",e().VarChar(50),P),f.input("isPaid",e().Bit,0),f.input("cusName",e().VarChar(200),Q),f.input("cusCode",e().Char(10),R),f.input("rowLine",e().Float,z),S&&T&&f.input("contactNo",e().VarChar(50),T),await f.query(`
        INSERT INTO dbo.Tbl_HoldUpsCloudTempQR (
          LocCode, TabelNo, OrderNo, UserID, UserName, AOR,
          ItemCode, QTY, ItemRemarks, TabelGrpID, TxnDateTime,
          LPax, FPax, MgrID, OrderType, SalesPrice, VoidRemark,
          InvoiceNo, IsPaid, CusName, CusCode, RowLine${S&&T?`, ${S}`:""}
        ) VALUES (
          @locCode, @table, @orderNo, @userId, @userName, @aor,
          @item, @qty, @remark, @grp, DATEADD(MINUTE, 330, GETUTCDATE()),
          @lpx, @fpx, @mgrId, @orderType, @price, @voidRemark,
          @inv, @isPaid, @cusName, @cusCode, @rowLine${S&&T?", @contactNo":""}
        );
      `)}return await g.commit(),{tableNo:B,tableGroup:a,invoiceNo:P,orderNo:C,locCode:A,itemCount:h.reduce((a,b)=>a+b.quantity,0),source:"database",orderType:b.takeaway?"TA":"DI"}}catch(b){try{await g.rollback()}catch{}if(b instanceof E)throw b;if(8152===b?.number){let b=[];for(let[a,c]of t)b.push(`  ${a}: ${Object.entries(c).map(([a,b])=>`${a}=${b}`).join(", ")}`);console.error("Order confirm error (SQL 8152 — value too long for column):",JSON.stringify(a,null,2)),console.error("Column sizes read from INFORMATION_SCHEMA:\n"+b.join("\n"))}throw console.error("Order confirm error:",b),new E("Order could not be saved. Please try again.",500)}}async function P(a,b=""){let c=n(a),d=n(b);if(!c||D(c)||!(0,f.P)())return{invoiceNo:"",lines:[]};let g=await (0,f.d)(),h=new Map,i="";try{let a=g.request();for(let b of(a.input("table",e().VarChar(20),c),(await a.query(`
      SELECT LTRIM(RTRIM(h.InvoiceNo)) AS InvoiceNo,
             LTRIM(RTRIM(h.ItemCode)) AS ItemCode,
             ISNULL(NULLIF(LTRIM(RTRIM(m.MenuItmDes)), ''), LTRIM(RTRIM(h.ItemCode))) AS ItemName,
             h.QTY, ISNULL(h.ItemRemarks, '') AS ItemRemarks, h.SalesPrice
      FROM dbo.Tbl_HoldUpsCloud AS h WITH (NOLOCK)
      LEFT JOIN dbo.Tbl_MenuItems AS m WITH (NOLOCK)
        ON m.MenuItmId = h.ItemCode
      WHERE LTRIM(RTRIM(h.TabelNo)) = @table
        AND ISNULL(h.IsPaid, 0) = 0
        AND h.TxnDateTime >= DATEADD(MINUTE, -60, DATEADD(MINUTE, 330, GETUTCDATE()))
      ORDER BY h.TxnDateTime DESC, h.ItemCode;
    `)).recordset)){if(i||(i=n(b.InvoiceNo)),n(b.InvoiceNo)!==i)continue;let a=`${n(b.ItemCode)}|${n(b.ItemRemarks)}`,c=h.get(a);c?c.qty+=o(b.QTY):h.set(a,{itemCode:n(b.ItemCode),name:n(b.ItemName),qty:o(b.QTY),remark:n(b.ItemRemarks),price:o(b.SalesPrice)})}}catch{}try{let a=g.request();for(let b of(a.input("table",e().VarChar(20),c),a.input("loc",e().VarChar(20),d),(await a.query(`
      SELECT LTRIM(RTRIM(q.InvoiceNo)) AS InvoiceNo,
             LTRIM(RTRIM(q.ItemCode)) AS ItemCode,
             ISNULL(NULLIF(LTRIM(RTRIM(m.MenuItmDes)), ''), LTRIM(RTRIM(q.ItemCode))) AS ItemName,
             q.QTY, ISNULL(q.ItemRemarks, '') AS ItemRemarks, q.SalesPrice
      FROM dbo.Tbl_HoldUpsCloudTempQR AS q WITH (NOLOCK)
      LEFT JOIN dbo.Tbl_MenuItems AS m WITH (NOLOCK)
        ON m.MenuItmId = q.ItemCode
      WHERE LTRIM(RTRIM(q.TabelNo)) = @table
        AND (@loc = '' OR LTRIM(RTRIM(q.LocCode)) = @loc)
        AND ISNULL(q.IsPaid, 0) = 0
        AND q.TxnDateTime >= DATEADD(MINUTE, -60, DATEADD(MINUTE, 330, GETUTCDATE()))
      ORDER BY q.TxnDateTime DESC, q.RowLine;
    `)).recordset)){if(i||(i=n(b.InvoiceNo)),n(b.InvoiceNo)!==i)continue;let a=`${n(b.ItemCode)}|${n(b.ItemRemarks)}`,c=h.get(a);c?c.qty+=o(b.QTY):h.set(a,{itemCode:n(b.ItemCode),name:n(b.ItemName),qty:o(b.QTY),remark:n(b.ItemRemarks),price:o(b.SalesPrice)})}}catch{}return{invoiceNo:i,lines:[...h.values()].filter(a=>a.itemCode&&a.qty>0)}}},62195:(a,b,c)=>{c.d(b,{Dc:()=>i,J9:()=>l,Pp:()=>p,m9:()=>v,vl:()=>h});var d=c(51084),e=c.n(d);let f="Tbl_CustomerMaster",g="Tbl_TxnNumbers";function h(){return(process.env.DEFAULT_LOC_CODE??"").trim()||"01"}function i(a){let b=String(a??"").replace(/[^0-9]/g,"");return b.startsWith("0094")?b=`0${b.slice(4)}`:b.startsWith("94")&&b.length>=11&&(b=`0${b.slice(2)}`),b.length>10&&!b.startsWith("0")&&(b=b.slice(-10)),b.slice(0,10)}let j=new Map;async function k(a,b){let c=b.toUpperCase(),d=j.get(c);if(d)return d;let f=a.request();f.input("t",e().VarChar(128),b);let g=await f.query(`
    SELECT
      COLUMN_NAME AS c,
      LOWER(DATA_TYPE) AS dt,
      IS_NULLABLE AS nul,
      COLUMN_DEFAULT AS def,
      COLUMNPROPERTY(OBJECT_ID(TABLE_SCHEMA + '.' + TABLE_NAME), COLUMN_NAME, 'IsIdentity') AS isId,
      CHARACTER_MAXIMUM_LENGTH AS maxLen
    FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_NAME = @t;
  `),h=new Map;for(let a of g.recordset){let b=String(a.c??"");b&&h.set(b.toUpperCase(),{name:b,type:String(a.dt??"").toLowerCase(),nullable:"YES"===String(a.nul??"").toUpperCase(),hasDefault:null!=a.def,isIdentity:1===Number(a.isId),maxLen:null==a.maxLen?null:Number(a.maxLen)})}return h.size&&j.set(c,h),h}function l(a,b){if(!a)return null;for(let c of b){let b=a.get(c.toUpperCase());if(b)return b}return null}function m(a,b){for(let c of b){let b=a.get(c.toUpperCase());if(b)return b.name}return null}let n=new Map;async function o(a){let b=n.get("v1");if(b)return b;let c=await k(a,f),d={codeCol:m(c,["CusCode","CustomerCode","Code"])??"CusCode",nameCol:m(c,["CusName","CustomerName","Name"])??"CusName",phoneCol:m(c,["RegTel","CusTel","CusMobile","Mobile","Phone","ContactNo"]),locCol:m(c,["LocCode","LocationCode"]),enableCol:m(c,["Enable","IsActive","Enabled"]),schema:c};return d.phoneCol||console.warn(`⚠️ ${f}: phone column හම්බුනේ නෑ (RegTel / CusTel / Mobile) — customer lookup/register skip වෙනවා`),d.schema.size&&n.set("v1",d),d}async function p(a,b,c={}){let d=await o(a);if(!d.phoneCol)return null;let g=i(b);if(g.length<9)return null;let h=a.request();h.input("phone",e().VarChar(20),g);let j=c.lock?"UPDLOCK, HOLDLOCK":"NOLOCK",k=await h.query(`
    SELECT TOP 1
      LTRIM(RTRIM(CAST([${d.codeCol}] AS VARCHAR(20)))) AS CusCode,
      LTRIM(RTRIM(CAST([${d.nameCol}] AS VARCHAR(200)))) AS CusName
    FROM dbo.${f} WITH (${j})
    WHERE ${d.enableCol?`ISNULL([${d.enableCol}], 1) = 1 AND `:""}
          RIGHT(${function(a){let b=`LTRIM(RTRIM(CAST(${a} AS VARCHAR(50))))`;for(let a of[" ","-","+","(",")",".","/","\\"])b=`REPLACE(${b}, '${a}', '')`;return b}(`[${d.phoneCol}]`)}, 9) = RIGHT(@phone, 9)
    ORDER BY [${d.codeCol}];
  `);if(!k.recordset.length)return null;let l=k.recordset[0],m=String(l.CusCode??"").trim();return m?{cusCode:m,cusName:String(l.CusName??"").trim()}:null}let q=new Map;async function r(a){let b=q.get("v1");if(b)return b;let c=await k(a,g),d={locCol:m(c,["LocCode","LocationCode"])??"LocCode",typeCol:m(c,["TxnType","TransType","Type"])??"TxnType",prefixCol:m(c,["Prefix","PreFix","Pre"])??"Prefix",noCol:m(c,["TxnNo","TransNo","No"])??"TxnNo",descCol:m(c,["TxnDescription","Description","Des"]),enableCol:m(c,["Enable","IsActive","Enabled"]),schema:c};return c.size&&q.set("v1",d),d}async function s(a,b){let c=await o(a),d=a.request();return d.input("code",e().VarChar(20),b),(await d.query(`
    SELECT TOP 1 1 AS Hit
    FROM dbo.${f} WITH (UPDLOCK, HOLDLOCK)
    WHERE LTRIM(RTRIM(CAST([${c.codeCol}] AS VARCHAR(20)))) = @code;
  `)).recordset.length>0}async function t(a,b){let c=await r(a),d=(b||h()).trim().slice(0,10),f=a.request();f.input("loc",e().VarChar(20),d);let i=await f.query(`
    SELECT TOP 1
      LTRIM(RTRIM(CAST([${c.prefixCol}] AS VARCHAR(10)))) AS Prefix,
      [${c.noCol}] AS TxnNo
    FROM dbo.${g} WITH (UPDLOCK, HOLDLOCK)
    WHERE LTRIM(RTRIM(CAST([${c.locCol}] AS VARCHAR(20)))) = @loc
      AND LTRIM(RTRIM(CAST([${c.typeCol}] AS VARCHAR(20)))) = 'CC'
      ${c.enableCol?`AND ISNULL([${c.enableCol}], 1) = 1`:""}
    ORDER BY [${c.noCol}] DESC;
  `),j="A",k=0;if(i.recordset.length){let a=i.recordset[0];j=String(a.Prefix??"").trim()||"A",k=Math.floor(Number(a.TxnNo)||0)}else{let b=a.request(),f=[`[${c.locCol}]`,`[${c.typeCol}]`,`[${c.prefixCol}]`,`[${c.noCol}]`],h=["@loc","@type","@prefix","@zero"];b.input("loc",e().VarChar(20),d),b.input("type",e().VarChar(20),"CC"),b.input("prefix",e().VarChar(10),j),b.input("zero",e().Float,0),c.descCol&&(f.push(`[${c.descCol}]`),h.push("@des"),b.input("des",e().VarChar(100),"Create Customer")),c.enableCol&&(f.push(`[${c.enableCol}]`),h.push("@en"),b.input("en",e().Bit,!0));let i=0;for(let[a,d]of c.schema){if(new Set([c.locCol,c.typeCol,c.prefixCol,c.noCol,c.descCol,c.enableCol].filter(a=>!!a).map(a=>a.toUpperCase())).has(a)||d.isIdentity||d.nullable||d.hasDefault)continue;let g=`x${i++}`;f.push(`[${d.name}]`),h.push(`@${g}`),d.type.includes("date")||d.type.includes("time")?b.input(g,e().DateTime,new Date):"bit"===d.type?b.input(g,e().Bit,!1):/int|float|decimal|numeric|money|real/.test(d.type)?b.input(g,e().Float,0):b.input(g,e().VarChar(50),"")}await b.query(`
      INSERT INTO dbo.${g} (${f.join(", ")})
      VALUES (${h.join(", ")});
    `)}let l=b=>{let f=a.request();return f.input("locUpd",e().VarChar(20),d),f.input("seq",e().Float,b),f.query(`
      UPDATE dbo.${g}
      SET [${c.noCol}] = @seq
      WHERE LTRIM(RTRIM(CAST([${c.locCol}] AS VARCHAR(20)))) = @locUpd
        AND LTRIM(RTRIM(CAST([${c.typeCol}] AS VARCHAR(20)))) = 'CC';
    `)};for(let b=1;b<=50;b+=1){let c=k+b,d=function(a,b,c=10){let d,e=String(a??"").trim(),f=String(Math.max(1,Math.floor(Number(b)||1))),g=Math.max(1,Math.min(Number.isFinite(d=Number(process.env.CUSTOMER_CODE_PAD??6))&&d>=1&&d<=9?Math.floor(d):6,c-e.length)),h=f.length>=g?f:f.padStart(g,"0");return`${e}${h}`.slice(0,c||50)}(j,c);if(!await s(a,d))return await l(c),{code:d,seq:c,prefix:j}}throw Error(`Could not allocate a customer code for location ${d} (Tbl_TxnNumbers 'CC' counter is exhausted)`)}async function u(a,b){let c=await o(a);if(!c.phoneCol)throw Error("Tbl_CustomerMaster has no phone column");let d=a.request(),g=[],h=[],i=new Set,j=(a,b,c,e)=>{g.push(`[${a}]`),h.push(`@${b}`),d.input(b,c,e),i.add(a.toUpperCase())};j(c.codeCol,"code",e().VarChar(20),b.code.slice(0,20)),j(c.nameCol,"name",e().VarChar(200),b.name.slice(0,200)),j(c.phoneCol,"phone",e().VarChar(30),b.phone.slice(0,30)),c.locCol&&j(c.locCol,"loc",e().VarChar(20),b.locCode.slice(0,10)),c.enableCol&&j(c.enableCol,"enable",e().Bit,!0);let k=0;for(let[a,b]of c.schema){if(i.has(a)||b.isIdentity||b.nullable||b.hasDefault)continue;let c=`ex${k++}`;g.push(`[${b.name}]`),h.push(`@${c}`);let f=b.type.includes("date")||b.type.includes("time")?new Date:"bit"!==b.type&&(/int|float|decimal|numeric|money|real/.test(b.type)?0:"");f instanceof Date?d.input(c,e().DateTime,f):"boolean"==typeof f?d.input(c,e().Bit,f):"number"==typeof f?d.input(c,e().Float,f):d.input(c,e().VarChar(50),String(f))}await d.query(`
    INSERT INTO dbo.${f} (${g.join(", ")})
    VALUES (${h.join(", ")});
  `)}async function v(a,b){let c=i(b.phone),d=String(b.name??"").trim().slice(0,200),e=(b.locCode||h()).trim().slice(0,10);if(c.length<9)throw Error("A valid phone number is required.");if(d.length<2)throw Error("A customer name is required.");let f=await p(a,c,{lock:!0});if(f)return{cusCode:f.cusCode,cusName:f.cusName,created:!1};let{code:g}=await t(a,e);await u(a,{locCode:e,phone:c,name:d,code:g});let j=await p(a,c);return{cusCode:j?.cusCode||g,cusName:j?.cusName||d,created:!0}}},73484:(a,b,c)=>{c.d(b,{Vd:()=>d}),c(55511),Buffer.from([0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15]);let d="TA"}};