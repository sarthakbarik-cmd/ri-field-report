import React from 'react';
import { AutoFitScaleContainer } from './AutoFitScaleContainer';

export interface GenericGenealogyNode {
  id: string;
  name: string;
  relationship: string;
  isDeceased?: boolean;
  statusVerified?: boolean;
  parentHeirId?: string | null;
  fatherOrHusbandName?: string;
  isApplicant?: boolean;
  age?: number;
  isMinor?: boolean;
}

export interface RevenueLineGenealogyTreeProps {
  rootName: string;
  rootSubtitle?: string;
  rootDetails?: string;
  nodes: GenericGenealogyNode[];
  isPrintVersion?: boolean;
  compact?: boolean;
  maxNodeWidth?: number;
  showGenerationLabels?: boolean;
  className?: string;
}

interface LayoutNode {
  id: string;
  name: string;
  relationship: string;
  isDeceased: boolean;
  statusVerified?: boolean;
  isApplicant: boolean;
  fatherOrHusbandName?: string;
  depth: number;
  width: number;
  height: number;
  x: number;
  y: number;
  children: LayoutNode[];
  /** Children split into rows so a large family fits the page width; each row hangs below the previous one. */
  rows: LayoutNode[][];
  /** Height of this node with everything below it. */
  subtreeHeight: number;
}

interface TreeConnection {
  parentX: number;
  parentY: number;
  midY: number;
  minChildX: number;
  maxChildX: number;
  childPoints: Array<{ x: number; y: number }>;
}

/**
 * RevenueLineGenealogyTree
 * Renders an official Revenue / Court style clean SVG Tidy-Tree layout.
 * Guarantees zero text collision and exact orthogonal vector connectors.
 */
export const RevenueLineGenealogyTree: React.FC<RevenueLineGenealogyTreeProps> = ({
  rootName,
  rootSubtitle = '(ସ୍ୱର୍ଗତ / Deceased)',
  rootDetails,
  nodes,
  maxNodeWidth = 110,
  showGenerationLabels = false,
  compact = false,
  className = '',
}) => {
  // Sizing constants
  const NODE_MIN_WIDTH = 96;
  const NODE_HEIGHT = 40;
  const NODE_GAP = 14;
  const LEVEL_GAP = 36;
  const PADDING = 16;
  const LEFT_GEN_OFFSET = showGenerationLabels ? 56 : 0;
  // Sibling rows wider than this wrap onto a new row, so an A4 page shows the tree at a readable size.
  const WRAP_WIDTH = 820;

  // Build recursive tree structure
  const buildLayoutTree = (): {
    root: LayoutNode;
    connections: TreeConnection[];
    totalWidth: number;
    totalHeight: number;
    maxDepth: number;
    wrapped: boolean;
  } => {
    // Helper to calculate required node width based on text length
    const getNodeWidth = (nameStr: string, relStr: string) => {
      const maxLen = Math.max((nameStr || '').length, (relStr || '').length + 6);
      const cap = Math.max(140, maxNodeWidth + 10);
      return Math.max(NODE_MIN_WIDTH, Math.min(cap, maxLen * 7.5 + 18));
    };

    // Recursive width calculation (Bottom-Up)
    const buildSubTree = (
      nodeId: string,
      name: string,
      rel: string,
      isDeceased: boolean,
      isApp: boolean,
      fatherName?: string,
      depth: number = 0,
      statusVerified?: boolean
    ): LayoutNode => {
      const childData = nodes.filter((n) => n.parentHeirId === nodeId);
      const children: LayoutNode[] = childData.map((c) =>
        buildSubTree(
          c.id,
          c.name || '---',
          c.relationship || 'Heir',
          !!c.isDeceased,
          !!c.isApplicant,
          c.fatherOrHusbandName,
          depth + 1,
          c.statusVerified
        )
      );

      const baseWidth = getNodeWidth(name, rel);
      const rows = wrapRows(children);
      const subtreeWidth = Math.max(baseWidth, ...rows.map(rowWidth));

      return {
        id: nodeId,
        name,
        relationship: rel,
        isDeceased,
        statusVerified,
        isApplicant: isApp,
        fatherOrHusbandName: fatherName,
        depth,
        width: subtreeWidth,
        height: NODE_HEIGHT,
        x: 0,
        y: 0,
        children,
        rows,
        subtreeHeight: stackHeight(NODE_HEIGHT, rows),
      };
    };

    // Direct generation-1 heirs under root
    const directHeirs = nodes.filter(
      (n) => !n.parentHeirId || !nodes.some((p) => p.id === n.parentHeirId)
    );

    const rootChildren: LayoutNode[] = directHeirs.map((c) =>
      buildSubTree(
        c.id,
        c.name || '---',
        c.relationship || 'Heir',
        !!c.isDeceased,
        !!c.isApplicant,
        c.fatherOrHusbandName,
        1,
        c.statusVerified
      )
    );

    const rootBaseWidth = Math.max(
      140,
      getNodeWidth(rootName || 'Deceased Person', rootSubtitle) + 20
    );
    const rootRows = wrapRows(rootChildren);
    const rootSubtreeWidth = Math.max(rootBaseWidth, ...rootRows.map(rowWidth));

    const root: LayoutNode = {
      id: 'root-rt-node',
      name: rootName || 'Deceased Person',
      relationship: rootSubtitle,
      isDeceased: true,
      isApplicant: false,
      fatherOrHusbandName: rootDetails,
      depth: 0,
      width: rootSubtreeWidth,
      height: NODE_HEIGHT + 4,
      x: 0,
      y: 0,
      children: rootChildren,
      rows: rootRows,
      subtreeHeight: stackHeight(NODE_HEIGHT + 4, rootRows),
    };

    // Top-Down Position Assignment Pass
    let maxDepth = 0;
    let wrapped = false;
    const connections: TreeConnection[] = [];

    const assignCoordinates = (
      node: LayoutNode,
      leftX: number,
      currentY: number
    ) => {
      node.y = currentY;
      if (node.depth > maxDepth) maxDepth = node.depth;
      if (node.rows.length > 1) wrapped = true;

      if (node.children.length === 0) {
        node.x = leftX + node.width / 2;
        return;
      }

      // Each row is centred in the node's width; row 2 onwards sits below the full height of the row above.
      let rowY = currentY + node.height + LEVEL_GAP;
      const placed = node.rows.map(row => {
        let curX = leftX + (node.width - rowWidth(row)) / 2;
        row.forEach(child => {
          assignCoordinates(child, curX, rowY);
          curX += child.width + NODE_GAP;
        });
        const y = rowY;
        rowY += rowHeight(row) + LEVEL_GAP;
        return { row, y };
      });

      // Center parent over its first row of children
      const firstRow = node.rows[0];
      node.x = (firstRow[0].x + firstRow[firstRow.length - 1].x) / 2;

      // Wrapped rows are joined by a trunk down the left side, clear of the cards.
      const trunkX = Math.min(...node.rows.map(row => leftX + (node.width - rowWidth(row)) / 2)) - NODE_GAP / 2;
      const parentBottomY = node.y + node.height / 2;
      placed.forEach(({ row, y }, index) => {
        const midY = y - node.height / 2 - LEVEL_GAP / 2;
        const childPoints = row.map((c) => ({ x: c.x, y: c.y - c.height / 2 }));
        const xs = childPoints.map(point => point.x);
        const wrappedRows = node.rows.length > 1;
        connections.push(index === 0 ? {
          parentX: node.x,
          parentY: parentBottomY,
          midY,
          minChildX: Math.min(...xs, wrappedRows ? trunkX : Infinity),
          maxChildX: Math.max(...xs),
          childPoints,
        } : {
          parentX: trunkX,
          parentY: placed[index - 1].y - node.height / 2 - LEVEL_GAP / 2,
          midY,
          minChildX: Math.min(trunkX, ...xs),
          maxChildX: Math.max(...xs),
          childPoints,
        });
      });
    };

    assignCoordinates(root, PADDING + LEFT_GEN_OFFSET, PADDING + 10);

    const totalWidth = Math.max(340, root.width + PADDING * 2 + LEFT_GEN_OFFSET);
    const totalHeight = root.subtreeHeight + PADDING * 2 + 10;

    return { root, connections, totalWidth, totalHeight, maxDepth, wrapped };
  };

  const rowWidth = (row: LayoutNode[]) => row.reduce((sum, c) => sum + c.width, 0) + Math.max(0, row.length - 1) * NODE_GAP;
  const rowHeight = (row: LayoutNode[]) => Math.max(...row.map(c => c.subtreeHeight));
  const stackHeight = (ownHeight: number, rows: LayoutNode[][]) => ownHeight + rows.reduce((sum, row) => sum + LEVEL_GAP + rowHeight(row), 0);
  /** Splits siblings into rows no wider than WRAP_WIDTH (a single very wide subtree keeps its own row). */
  const wrapRows = (children: LayoutNode[]) => {
    const rows: LayoutNode[][] = [];
    for (const child of children) {
      const row = rows[rows.length - 1];
      if (row && rowWidth([...row, child]) <= WRAP_WIDTH) row.push(child);
      else rows.push([child]);
    }
    // Balance the rows so the last one is not left nearly empty.
    if (rows.length > 1) {
      const perRow = Math.ceil(children.length / rows.length);
      const balanced: LayoutNode[][] = [];
      for (let i = 0; i < children.length; i += perRow) balanced.push(children.slice(i, i + perRow));
      if (balanced.length === rows.length && balanced.every(row => row.length === 1 || rowWidth(row) <= WRAP_WIDTH)) return balanced;
    }
    return rows;
  };

  const { root, connections, totalWidth, totalHeight, maxDepth, wrapped } = buildLayoutTree();


  const odiaDigits = ['୦', '୧', '୨', '୩', '୪', '୫', '୬', '୭', '୮', '୯'];
  const toOdiaGen = (num: number) =>
    String(num)
      .split('')
      .map((d) => odiaDigits[parseInt(d, 10)] ?? d)
      .join('');

  // Helper to render all nodes recursively
  const renderSvgNode = (node: LayoutNode) => {
    const isRoot = node.id === 'root-rt-node';
    const cardWidth = isRoot
      ? Math.min(node.width, Math.max(200, maxNodeWidth + 40))
      : Math.min(node.width - 4, maxNodeWidth);
    const cardHeight = node.height;
    const isApp = node.isApplicant;
    const isDec = node.isDeceased;
    const displayNameLen = (node.name || '').length;
    const nameFontSize = isRoot
      ? displayNameLen > 24 ? '10.5px' : '12px'
      : displayNameLen > 18 ? '9.5px' : '10.5px';

    return (
      <g key={node.id} className="transition-all select-none">
        {/* Node Box or Border */}
        {isRoot ? (
          <rect
            x={node.x - cardWidth / 2}
            y={node.y - cardHeight / 2}
            width={cardWidth}
            height={cardHeight}
            rx={4}
            fill="#f8fafc"
            stroke="#0f172a"
            strokeWidth={1.8}
          />
        ) : (
          <rect
            x={node.x - cardWidth / 2}
            y={node.y - cardHeight / 2}
            width={cardWidth}
            height={cardHeight}
            rx={4}
            fill={isApp ? '#fef3c7' : isDec ? '#f8fafc' : '#ffffff'}
            stroke={isApp ? '#d97706' : isDec ? '#94a3b8' : '#334155'}
            strokeWidth={isApp ? 1.5 : 1.2}
            strokeDasharray={isDec && !isRoot ? '3,2' : undefined}
          />
        )}

        {/* Name Text */}
        <text
          x={node.x}
          y={node.y - (isRoot ? 4 : 3)}
          textAnchor="middle"
          dominantBaseline="central"
          fill="#0f172a"
          fontSize={nameFontSize}
          fontWeight={isRoot || isApp ? 'bold' : '600'}
        >
          {isDec && !isRoot ? '† ' : ''}
          {isApp ? '★ ' : ''}
          {node.name}
        </text>

        {/* Relationship and Status text */}
        <text
          x={node.x}
          y={node.y + (isRoot ? 11 : 9)}
          textAnchor="middle"
          dominantBaseline="central"
          fill={isDec ? '#475569' : '#334155'}
          fontSize={isRoot ? '9px' : '8.5px'}
          fontWeight="500"
        >
          {isRoot ? (
            node.relationship
          ) : (
            `(${node.relationship}) ${node.statusVerified === false ? '[ଯାଞ୍ଚ ବାକି]' : isDec ? '[ମୃତ]' : isApp ? '[ଆବେଦନ]' : '[ଜୀବିତ]'}`
          )}
        </text>
      </g>
    );
  };

  // Flatten all nodes for SVG rendering
  const allNodes: LayoutNode[] = [];
  const collectNodes = (n: LayoutNode) => {
    allNodes.push(n);
    n.children.forEach(collectNodes);
  };
  collectNodes(root);

  const left = compact ? Math.min(...allNodes.map(node => node.x - node.width / 2)) - 8 : 0;
  const right = compact ? Math.max(...allNodes.map(node => node.x + node.width / 2)) + 8 : totalWidth;
  const top = compact ? root.y - root.height / 2 - 8 : 0;
  const bottom = compact ? Math.max(...allNodes.map(node => node.y + node.height / 2)) + 8 : totalHeight;
  const graphic = (
        <svg
          viewBox={`${left} ${top} ${right - left} ${bottom - top}`}
          width={right - left}
          height={bottom - top}
          className="overflow-visible block mx-auto font-sans"
          style={{ maxWidth: '100%', ...(compact ? { height: 'auto' } : {}) }}
        >
          {/* Defs for arrowheads and markers */}
          <defs>
            <marker
              id="genealogy-dot"
              viewBox="0 0 6 6"
              refX="3"
              refY="3"
              markerWidth="4"
              markerHeight="4"
            >
              <circle cx="3" cy="3" r="2.5" fill="#1e293b" />
            </marker>
          </defs>

          {/* SVG Vector Connections (Orthogonal tree bus-bars) */}
          {connections.map((conn, idx) => (
            <g key={`conn-${idx}`}>
              {/* Parent vertical drop line to bus bar */}
              <line
                x1={conn.parentX}
                y1={conn.parentY}
                x2={conn.parentX}
                y2={conn.midY}
                stroke="#1e293b"
                strokeWidth={1.5}
              />
              {/* Junction dot on parent stem */}
              <circle cx={conn.parentX} cy={conn.midY} r={2} fill="#1e293b" />

              {/* Horizontal crossbar spanning from first child to last child */}
              {conn.childPoints.length > 1 && (
                <line
                  x1={conn.minChildX}
                  y1={conn.midY}
                  x2={conn.maxChildX}
                  y2={conn.midY}
                  stroke="#1e293b"
                  strokeWidth={1.5}
                />
              )}

              {/* Vertical lines dropping to each child */}
              {conn.childPoints.map((cp, cIdx) => (
                <g key={`child-line-${cIdx}`}>
                  <line
                    x1={cp.x}
                    y1={conn.midY}
                    x2={cp.x}
                    y2={cp.y}
                    stroke="#1e293b"
                    strokeWidth={1.5}
                  />
                  {/* Junction dot at horizontal bar connection */}
                  <circle cx={cp.x} cy={conn.midY} r={2} fill="#1e293b" />
                </g>
              ))}
            </g>
          ))}

          {/* Optional Left Margin Generation Markers (କ୍ର.ନଂ ୧, ୨, ୩...) */}
          {/* Generation labels assume one row per generation; hidden once rows wrap. */}
          {showGenerationLabels && !wrapped &&
            Array.from({ length: maxDepth }, (_, idx) => {
              const genNum = idx + 1;
              const genY = PADDING + 10 + genNum * (NODE_HEIGHT + LEVEL_GAP);
              return (
                <text
                  key={`gen-label-${genNum}`}
                  x={10}
                  y={genY}
                  dominantBaseline="central"
                  fill="#334155"
                  fontSize="10px"
                  fontWeight="700"
                >
                  {`କ୍ର.ନଂ ${toOdiaGen(genNum)}`}
                </text>
              );
            })}

          {/* Render All Tree Nodes */}
          {allNodes.map(renderSvgNode)}
        </svg>
  );
  return <div className={`w-full overflow-hidden ${className}`}>
    {compact ? graphic : <AutoFitScaleContainer maxHeight={280} className="w-full">{graphic}</AutoFitScaleContainer>}
  </div>;
};
