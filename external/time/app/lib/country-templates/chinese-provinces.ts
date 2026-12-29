import { anhui } from "./regions/cn-ah.ts";
import { beijing } from "./regions/cn-bj.ts";
import { chongqing } from "./regions/cn-cq.ts";
import { fujian } from "./regions/cn-fj.ts";
import { guangdong } from "./regions/cn-gd.ts";
import { gansu } from "./regions/cn-gs.ts";
import { guangxi } from "./regions/cn-gx.ts";
import { guizhou } from "./regions/cn-gz.ts";
import { henan } from "./regions/cn-ha.ts";
import { hubei } from "./regions/cn-hb.ts";
import { hebei } from "./regions/cn-he.ts";
import { hainan } from "./regions/cn-hi.ts";
import { heilongjiang } from "./regions/cn-hl.ts";
import { hunan } from "./regions/cn-hn.ts";
import { jilin } from "./regions/cn-jl.ts";
import { jiangsu } from "./regions/cn-js.ts";
import { jiangxi } from "./regions/cn-jx.ts";
import { liaoning } from "./regions/cn-ln.ts";
import { innerMongolia } from "./regions/cn-nm.ts";
import { ningxia } from "./regions/cn-nx.ts";
import { qinghai } from "./regions/cn-qh.ts";
import { sichuan } from "./regions/cn-sc.ts";
import { shandong } from "./regions/cn-sd.ts";
import { shanghai } from "./regions/cn-sh.ts";
import { shaanxi } from "./regions/cn-sn.ts";
import { shanxi } from "./regions/cn-sx.ts";
import { tianjin } from "./regions/cn-tj.ts";
import { xinjiang } from "./regions/cn-xj.ts";
import { tibet } from "./regions/cn-xz.ts";
import { yunnan } from "./regions/cn-yn.ts";
import { zhejiang } from "./regions/cn-zj.ts";
import type { RegionTemplate } from "./template.ts";

/**
 * The templates of China's provinces, autonomous regions and municipalities:
 * every one has more leave than the national rules give.
 */
export const chineseProvinces: readonly RegionTemplate[] = [
  anhui,
  beijing,
  chongqing,
  fujian,
  gansu,
  guangdong,
  guangxi,
  guizhou,
  hainan,
  hebei,
  heilongjiang,
  henan,
  hubei,
  hunan,
  innerMongolia,
  jiangsu,
  jiangxi,
  jilin,
  liaoning,
  ningxia,
  qinghai,
  shaanxi,
  shandong,
  shanghai,
  shanxi,
  sichuan,
  tianjin,
  tibet,
  xinjiang,
  yunnan,
  zhejiang,
];
