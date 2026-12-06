/** 班级报告的公共入口。弹窗的焦点、关闭和路由清理由公共弹窗模块负责。 */
import {openAnalysisDialog} from './analysis-dialog.js';
import {bindConsoleRegion} from './class-console-view.js';

export {renderClassConsole} from './class-console-view.js';

/** 既可传一个区域，也可传包含多个区域的页面根节点。 */
export function bindClassConsole(root) {
  if (root?.matches?.('[data-class-console]')) bindConsoleRegion(root, openAnalysisDialog);
  else root?.querySelectorAll?.('[data-class-console]').forEach(region => bindConsoleRegion(region, openAnalysisDialog));
}
