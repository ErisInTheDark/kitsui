/**
 * @fileoverview Main entry point for kitsui.
 *
 * Exports the public API: Component, State, and their associated manipulators and types.
 *
 * **Side effect:** Registers internal component and State extensions on module import.
 * These enable advanced features and should not be manually invoked.
 */

import breakdownExtension from "./component/extensions/breakdownExtension";
import compositionExtension from "./component/extensions/compositionExtension";
import interactionExtension from "./component/extensions/interactionExtension";
import lineageExtension from "./component/extensions/lineageExtension";
import placeExtension from "./component/extensions/placeExtension";
import collectionExtension from "./state/extensions/collectionExtension";
import forwardExtension from "./state/extensions/forwardExtension";
import groupExtension from "./state/extensions/groupExtension";
import logicExtension from "./state/extensions/logicExtension";
import mappingExtension from "./state/extensions/mappingExtension";
import temporalExtension from "./state/extensions/temporalExtension";
import triggerExtension from "./state/extensions/triggerExtension";
// Model fields' `$x` states.
import "./state/LazyState";

breakdownExtension();
compositionExtension();
interactionExtension();
lineageExtension();
placeExtension();
collectionExtension();
forwardExtension();
groupExtension();
logicExtension();
mappingExtension();
temporalExtension();
triggerExtension();

export { AriaManipulator } from "./component/AriaManipulator";
export type {
    AriaBooleanInput,
    AriaBooleanMixed,
    AriaBooleanMixedInput,
    AriaCurrent,
    AriaCurrentInput,
    AriaLive,
    AriaLiveInput,
    AriaReference,
    AriaReferenceInput,
    AriaReferenceSelection,
    AriaRole,
    AriaRoleInput,
    AriaText,
    AriaTextInput
} from "./component/AriaManipulator";
export { AttributeManipulator } from "./component/AttributeManipulator";
export type {
    AttributeEntry,
    AttributeNameInput,
    AttributeNameSelection,
    AttributeValue,
    AttributeValueInput,
    AttributeValueSelection
} from "./component/AttributeManipulator";
export { ClassManipulator } from "./component/ClassManipulator";
export type { Falsy, StyleInput, StyleSelection } from "./component/ClassManipulator";
export { Component } from "./component/Component";
export { default as Holder } from "./component/Holder";
export { default as Tag } from "./component/Tag";
export type { ComponentBuilderIdentity } from "./component/extensions/compositionExtension";
export type { DescendantsOptions } from "./component/extensions/lineageExtension";
export type {
    ComponentBuilderFunction,
    ComponentChild,
    ComponentChildren,
    ComponentExtensionFactory,
    ComponentFromSource,
    ComponentRender,
    ComponentSelection,
    ComponentSelectionState,
    ComponentSource,
    InsertWhere
} from "./component/Component";
export { Draggable } from "./component/Draggable";
export type {
    DragComponentEvent,
    DragEventDetail,
    DragInputCancel,
    DragInputEnd,
    DragInputAdapter,
    DragInputMove,
    DragInputReceiver,
    DragInputSource,
    DragInputStart,
    DragPhase,
    DragPoint,
    DragPreviewContext,
    DragPreviewRenderer,
    DragPosition,
    DragStartContext,
    DraggableComponent,
    DraggableEvents,
    DraggableExtensions,
    DraggableOptions
} from "./component/Draggable";
export { DropTarget } from "./component/DropTarget";
export type {
    DropTargetContext,
    DropTargetExtensions,
    DropTargetOptions
} from "./component/DropTarget";
export { EventManipulator } from "./component/EventManipulator";
export type { ComponentEvent, ComponentEventListener, EventListenerInput } from "./component/EventManipulator";
export type { Place, PlacementTarget, PlacerFunction } from "./component/extensions/placeExtension";
export { GenericClaimManipulator } from "./component/GenericClaimManipulator";
export { GenericPropertyManipulator } from "./component/GenericPropertyManipulator";
export { Marker } from "./component/Marker";
export type { ExtendableMarkerClass, MarkerEventMap, MarkerExtensions, MarkerStaticExtensions } from "./component/Marker";
export { OwnerManipulator } from "./component/OwnerManipulator";
export {
    Style, StyleAnimation, StyleFontFace, StyleImport, StyleReset, StyleRoot, StyleSelector, darkScheme, elements, lightScheme, mediaQuery,
    pseudoAfter, pseudoBefore,
    whenActive, whenActiveSelf,
    whenClosed,
    whenDisabled,
    whenEmpty, whenEven,
    whenFirst, whenFocus, whenFocusAny, whenFocusAnySelf, whenFocusSelf, whenFull,
    whenHover, whenHoverSelf,
    whenLast, whenMiddle,
    whenNotFirst, whenNotLast,
    whenOdd,
    whenOpen
} from "./component/Style";
export type { AnimatedStyleDefinition, FontFaceDefinition, KeyframesDefinition, QueryExpression, StyleDefinition, StyleNestedDefinition, StyleValue } from "./component/Style";
export { StyleManipulator } from "./component/StyleManipulator";
export type { StyleAttributeDefinition, StyleAttributeInput, StyleAttributeValue, StyleAttributeValueInput } from "./component/StyleManipulator";
export { StyleTokens } from "./component/StyleTokens";
export { Sortable } from "./component/Sortable";
export type {
    SortableExtensions,
    SortableOptions,
    SortableTransfer,
    SortableTransferContext
} from "./component/Sortable";
export { TextManipulator } from "./component/TextManipulator";
export type { TextInput, TextSelection, TextValue } from "./component/TextManipulator";
export { Emitter } from "./event/Emitter";
export { Collection } from "./state/collections/Collection";
export type { CollectionExtensions } from "./state/collections/Collection";
export { CollectionCore } from "./state/collections/CollectionCore";
export type { CollectionWatcher } from "./state/collections/CollectionCore";
export { CollectionView } from "./state/collections/CollectionView";
export { ItemInputs } from "./state/collections/ItemInputs";
export type { ItemInput } from "./state/collections/ItemInputs";
export type { FlatMapResult } from "./state/collections/views/FlatMapView";
export { MapCollection } from "./state/collections/MapCollection";
export type { MapCollectionExtensions } from "./state/collections/MapCollection";
export { StateList } from "./state/collections/StateList";
export { StateMap } from "./state/collections/StateMap";
export { StateSet } from "./state/collections/StateSet";
export { AsyncPending } from "./state/extensions/mappingExtension";
export type {
    AsyncRejected,
    AsyncResolved,
    AsyncResult,
    AsyncSettled,
    AsyncState,
    Mapper
} from "./state/extensions/mappingExtension";
export type { ChangeFilter } from "./state/extensions/triggerExtension";
export { Fields } from "./state/Fields";
export { Owner, State } from "./state/State";
export type {
    CleanupFunction,
    ExtendableStateClass,
    StateEqualityFunction,
    StateListener,
    StateOptions,
    StateUpdater
} from "./state/State";
export { flushNextTickChecks } from "./utility/nextTickCheck";
export { OrphanError, traceOrphans } from "./utility/orphanCheck";

