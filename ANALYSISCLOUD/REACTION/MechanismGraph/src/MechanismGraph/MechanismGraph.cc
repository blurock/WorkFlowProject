/*  FILE     MechanismGraph.cc
**  PACKAGE  MechanismGraph
**  AUTHOR   Edward S. Blurock
**
**  CONTENT
**    Exported functions for the "MechanismGraph" package.
**
**  REFERENCES
**
**  COPYRIGHT (C) 1997 Edward S. Blurock
*/

 
/*I  . . . INCLUDES  . . . . . . . . . . . . . . . . . . . . . . . . . . . . 
*/
// clang-format off
#include "FullSystem.hh"
#include "Dbase.hh"
#include "Pairs.hh"
#include "Graph.hh"
#include "GraphCycle.hh"
#include "GeneralGraph.hh"
#include "StaticAtom.hh"
#include "MolAtom.hh"
#include "MolBond.hh"
#include "Molecule.hh"
#include "ThermoProps.hh"
#include "Rxn.hh"
#include "Mechanism.hh"
#include "MechanismGraph.hh"
#include <map>
#include <set>
#include <string>
#include <vector>
// clang-format on

/*S RxnDataMechanismNode
 */ 
/*F RxnDataMechanismNode()  . . . . . . . . . . . . . . . . . . . empty constructor
**
**  DESCRIPTION
**    
**  REMARKS
**
*/
RxnDataMechanismNode::RxnDataMechanismNode()
{
  Identification = MECHANISMGRAPH_NODE_ID;
  NameTag = MECHANISMGRAPH_NODE_NAME;
  SetType(Identification);
  String name("Object.");
  name.AppendToEnd(NameTag);
  EncodeDecodeClass = name;
} 
/*F RxnDataMechanismNode(data)  . . . . . . . . . . . . . . . . .  copy constructor
**
**  DESCRIPTION
**    data: data to be copied
**
**  REMARKS
**
*/
RxnDataMechanismNode::RxnDataMechanismNode(const RxnDataMechanismNode& data)
  : BaseDataNode(data)
{
}
/*F Read(in,objc) . . . . . . . . . . . . . . . . . .  Read in RxnDataMechanismNode
**
**  DESCRIPTION
**    in: The input stream
**    objc: The class definition
**
**  REMARKS
**
*/
bool RxnDataMechanismNode::Read(istream& in, DataObjectClass* objc)
{
  StreamObjectInput str(in,' ');
  NameTag = str.ReadNext();
  return Read(in,objc,NameTag);
}
/*F Read(in,objc,name)  . . . . . . . . . . . . . . .  Read in RxnDataMechanismNode
**
**  DESCRIPTION
**    in: The input stream
**    objc: The class definition
**    name: The name of the object (already assigned)
**
**  REMARKS
**
*/
bool RxnDataMechanismNode::Read(istream& in, DataObjectClass* objc, const String& name)
{
  bool result = BaseDataNode::Read(in,objc,name);
  
  return result;
}
 
/*F out1 = print(out) . . . . . . . . . . . . . . . . . . . .  RxnDataMechanismNode
**
**  DESCRIPTION
**    out,out1: The output buffer
**
**  REMARKS
**
*/
ostream& RxnDataMechanismNode::print(ostream& out) const
{
  BaseDataNode::print(out);
  //PointerPrint(out,"The List of Parameters: ","No Parameters",Parameters);
  // The rest

  return out;
}
/*F obj = Clone() . . . . . . . . . . . . . . . . . . . . . . .RxnDataMechanismNode
**
**  DESCRIPTION
**    obj: The copy
**
**  REMARKS
**
*/
Identify * RxnDataMechanismNode::Clone()
{
  RxnDataMechanismNode *obj = new RxnDataMechanismNode(*this);
  return obj;
}
 
/*F CopyClone(obj)  . . . . . . . . . . . . . . . . . . . . . .RxnDataMechanismNode
**
**  DESCRIPTION
**    obj: The object to be copied
**
**  REMARKS
**
*/
void RxnDataMechanismNode::CopyClone(Identify * obj)
{
  RxnDataMechanismNode *objfull = (RxnDataMechanismNode *) obj;
  *this = *objfull;
  //Parameter = (BaseData... *) PointerClone(objfull->Parameter)
}
 
/*F ans = EncodeThis(buffer)  . . . . . . . . . . . . . . . .  RxnDataMechanismNode
**
**  DESCRIPTION
**    buffer: The buffer
**    ans: True if successful
**
**  REMARKS
**
*/
bool RxnDataMechanismNode::EncodeThis(CommBuffer& buffer)
{
  bool result = BaseDataNode::EncodeThis(buffer);
  //result = result && ---.EncodeThis(buffer);
  //result = result && Encode(buffer,---);
  //result = result && PointerEncode(buffer,Parameters);

  return result;
}
/*F ans = DecodeThis(buffer)  . . . . . . . . . . . . . . . .  RxnDataMechanismNode
**
**  DESCRIPTION
**    buffer: The buffer
**    ans: True if successful
**
**  REMARKS
**
*/
bool RxnDataMechanismNode::DecodeThis(CommBuffer& buffer)
{
  bool result = BaseDataNode::DecodeThis(buffer);
  // The rest

  return result;
}
 
 
/*S RxnMechanismNodeClass
 */
/*F RxnMechanismNodeClass() . . . . . . . . . . . . . . . . . . . empty constructor
**
**  DESCRIPTION
**
**  REMARKS
**
*/
RxnMechanismNodeClass::RxnMechanismNodeClass()
{
  Identification = MECHANISMGRAPH_NODE_ID;
  NameTag = MECHANISMGRAPH_NODE_NAME;
  SubClass = "Node";
  EncodeDecodeClass = NameTag;
} 
/*F RxnMechanismNodeClass(data) . . . . . . . . . . . . . . . . .  copy constructor
**
**  DESCRIPTION
**     data: The class to be copied
**
**  REMARKS
**
*/
RxnMechanismNodeClass::RxnMechanismNodeClass(const RxnMechanismNodeClass& data)
  : DataNodeClass(data)
{
} 
 
/*F RxnMechanismNodeClass(id,name,descr)  . . . . . . . . . . . . . . . constructor
**
**  DESCRIPTION
**    id: The ID of the object class
**    name: The name of the object class
**    descr: A text description of the object
**
**
**  REMARKS
**
*/
RxnMechanismNodeClass::RxnMechanismNodeClass(const int id, 
				 const String& name,
				 const String& descr)
  : DataNodeClass(id,name,descr)
{
  SubClass = "Node";
  EncodeDecodeClass = "MechanismNode";
}
 
/*F out1 = print(out) . . . . . . . . . . . . . . . . . . . . RxnMechanismNodeClass
**
**  DESCRIPTION
**    out1,out: The output buffer
**
**  REMARKS
**
*/
ostream& RxnMechanismNodeClass::print(ostream& out) const
{
  DataNodeClass::print(out);
  //PointerPrint(out,"  The Class: "," No Class Defined ",Class);
  // the rest
       
       return out;
}
 
/*F in1 = Read(in)  . . . . . . . . . . . . . . . . . . . . . RxnMechanismNodeClass
**
**  DESCRIPTION
**    in,in1: The input buffer
**
**    This reads in the rest of the information (after the type
**    has been determined from the first line.  For the
**    base RxnMechanismNodeClass, there is no further information.
**
**  REMARKS
**
*/
bool RxnMechanismNodeClass::Read(istream& in, DataSetOfObjectsClass &set)
{
  bool result = DataNodeClass::Read(in,set);
  //result = result && PointerClassRead(in,(DataObjectClass *&) Class,
  //COREOBJECTS_BASE_NAME,
  //set," No Class ");
  return result;
}
 
/*F CopyClone(objc) . . . . . . . . . . . . . . . . . . . . . RxnMechanismNodeClass
**
**  DESCRIPTION
**    objc: The class to be copied
**
**  REMARKS
**
*/
void RxnMechanismNodeClass::CopyClone(Identify *  objc)
{
  RxnMechanismNodeClass *objcfull = (RxnMechanismNodeClass *) objc;
  *this = *objcfull;
  //ParameterClass = (DataSetOfObjectsClass *) PointerClone(objcfull->ParameterClass);
}
/*F objc = Clone()  . . . . . . . . . . . . . . . . . . . . . RxnMechanismNodeClass
**
**  DESCRIPTION
**    objc: The object class that was created
**
**  REMARKS
**
*/
Identify * RxnMechanismNodeClass::Clone()
    {
      RxnMechanismNodeClass* id = new RxnMechanismNodeClass(*this);
      return (Identify *) id;
    }
/*F ans = EncodeThis(buffer)  . . . . . . . . . . . . . . . . RxnMechanismNodeClass
**
**  DESCRIPTION
**    buffer: The buffer
**    ans: true if successful
**
**  REMARKS
**
*/
bool RxnMechanismNodeClass::EncodeThis(CommBuffer& buffer)
{
  bool result = DataNodeClass::EncodeThis(buffer);
  //result = result && PointerEncode(buffer,Class);
  // result = result && Encode(buffer,------);

  return result;
}
/*F ans = DecodeThis(buffer)  . . . . . . . . . . . . . . . . RxnMechanismNodeClass
**
**  DESCRIPTION
**    buffer: The buffer
**    ans: true if successful
**
**  REMARKS
**
*/
bool RxnMechanismNodeClass::DecodeThis(CommBuffer& buffer)
{
  bool result = DataNodeClass::DecodeThis(buffer);
  //result = result && PointerDecode(buffer,(BaseDataObject *&) Class);
  //result = result && Decode(buffer,-----);

  return result;
}
/*F obj = BaseDataObjectExample() . . . . . . . . . . . . .  create an object
**
**  DESCRIPTION
**    obj: The created object
**
**    This function is used to create an empty instance of a object 
**    given the class.  This is used so that the virtual functions
**    of the object can be used.
**
**  REMARKS
**
*/
BaseDataObject * RxnMechanismNodeClass::BaseDataObjectExample()
{ 
  BaseDataObject *obj = new RxnDataMechanismNode();
  obj->SetType(Identification);
  return obj;
}
/*F ans = TopDecode(buffer,obj) . . . . . . . . . . . . . . . RxnMechanismNodeClass
**
**  DESCRIPTION
**    buffer: The buffer 
**    obj: The object
**    ans: True if successful
**
**  REMARKS
**
*/
bool TopDecode(CommBuffer& buffer, RxnMechanismNodeClass*& obj)
     {
     obj = new RxnMechanismNodeClass;
     return obj->DecodeThis(buffer);
     }
/*F ans = TopDecode(buffer,obj) . . . . . . . . . . . . . . . RxnDataMechanismNode
**
**  DESCRIPTION
**    buffer: The buffer 
**    obj: The object
**    ans: True if successful
**
**  REMARKS
**
*/
bool TopDecode(CommBuffer& buffer, RxnDataMechanismNode*& obj)
     {
     obj = new RxnDataMechanismNode;
     return obj->DecodeThis(buffer);
     }
/*S RxnDataMechanismEdge
 */ 
/*F RxnDataMechanismEdge()  . . . . . . . . . . . . . . . . . . . empty constructor
**
**  DESCRIPTION
**    
**  REMARKS
**
*/
RxnDataMechanismEdge::RxnDataMechanismEdge()
{
  Identification = MECHANISMGRAPH_EDGE_ID;
  NameTag = MECHANISMGRAPH_EDGE_NAME;
  SetType(Identification);
  String name("Object.");
  name.AppendToEnd(NameTag);
  EncodeDecodeClass = name;
} 
/*F RxnDataMechanismEdge(data)  . . . . . . . . . . . . . . . . .  copy constructor
**
**  DESCRIPTION
**    data: data to be copied
**
**  REMARKS
**
*/
RxnDataMechanismEdge::RxnDataMechanismEdge(const RxnDataMechanismEdge& data)
  : BaseDataEdge(data),
    Name(data.Name),
    reverseReaction(data.reverseReaction)
{
}
/*F Read(in,objc) . . . . . . . . . . . . . . . . . .  Read in RxnDataMechanismEdge
**
**  DESCRIPTION
**    in: The input stream
**    objc: The class definition
**
**  REMARKS
**
*/
bool RxnDataMechanismEdge::Read(istream& in, DataObjectClass* objc)
{
  StreamObjectInput str(in,' ');
  NameTag = str.ReadNext();
  return Read(in,objc,NameTag);
}
/*F Read(in,objc,name)  . . . . . . . . . . . . . . .  Read in RxnDataMechanismEdge
**
**  DESCRIPTION
**    in: The input stream
**    objc: The class definition
**    name: The name of the object (already assigned)
**
**  REMARKS
**
*/
bool RxnDataMechanismEdge::Read(istream& in, DataObjectClass* objc, const String& name)
{
  bool result = BaseDataEdge::Read(in,objc,name);
  StreamObjectInput str(in,' ');
  Name = str.ReadNext();
  String rev = str.ReadNext();
  if(rev == "Reverse")
    reverseReaction = true;
  else
    reverseReaction = false;
  return result;
}
 
/*F out1 = print(out) . . . . . . . . . . . . . . . . . . . .  RxnDataMechanismEdge
**
**  DESCRIPTION
**    out,out1: The output buffer
**
**  REMARKS
**
*/
ostream& RxnDataMechanismEdge::print(ostream& out) const
{
  BaseDataEdge::print(out);
  out << " Object Name: " << Name << " ";
  if(reverseReaction) 
    out << "(with Reverse) ";
  return out;
}
/*F obj = Clone() . . . . . . . . . . . . . . . . . . . . . . .RxnDataMechanismEdge
**
**  DESCRIPTION
**    obj: The copy
**
**  REMARKS
**
*/
Identify * RxnDataMechanismEdge::Clone()
{
  RxnDataMechanismEdge *obj = new RxnDataMechanismEdge(*this);
  return obj;
}
 
/*F CopyClone(obj)  . . . . . . . . . . . . . . . . . . . . . .RxnDataMechanismEdge
**
**  DESCRIPTION
**    obj: The object to be copied
**
**  REMARKS
**
*/
void RxnDataMechanismEdge::CopyClone(Identify * obj)
{
  RxnDataMechanismEdge *objfull = (RxnDataMechanismEdge *) obj;
  *this = *objfull;
  //Parameter = (BaseData... *) PointerClone(objfull->Parameter)
}
 
/*F ans = EncodeThis(buffer)  . . . . . . . . . . . . . . . .  RxnDataMechanismEdge
**
**  DESCRIPTION
**    buffer: The buffer
**    ans: True if successful
**
**  REMARKS
**
*/
bool RxnDataMechanismEdge::EncodeThis(CommBuffer& buffer)
{
  bool result = BaseDataEdge::EncodeThis(buffer);
  //result = result && ---.EncodeThis(buffer);
  result = result && Encode(buffer,Name);
  result = result && BoolEncode(buffer,reverseReaction);
  //result = result && PointerEncode(buffer,Parameters);

  return result;
}
/*F ans = DecodeThis(buffer)  . . . . . . . . . . . . . . . .  RxnDataMechanismEdge
**
**  DESCRIPTION
**    buffer: The buffer
**    ans: True if successful
**
**  REMARKS
**
*/
bool RxnDataMechanismEdge::DecodeThis(CommBuffer& buffer)
{
  bool result = BaseDataEdge::DecodeThis(buffer);
  result = result && Decode(buffer,Name);
  result = result && BoolDecode(buffer,reverseReaction);

  return result;
}
/*S RxnMechanismEdgeClass
 */
/*F RxnMechanismEdgeClass() . . . . . . . . . . . . . . . . . . . empty constructor
**
**  DESCRIPTION
**
**  REMARKS
**
*/
RxnMechanismEdgeClass::RxnMechanismEdgeClass()
{
  Identification = MECHANISMGRAPH_EDGE_ID;
  NameTag = MECHANISMGRAPH_EDGE_NAME;
  SubClass = "Edge";
  EncodeDecodeClass = NameTag;
} 
/*F RxnMechanismEdgeClass(data) . . . . . . . . . . . . . . . . .  copy constructor
**
**  DESCRIPTION
**     data: The class to be copied
**
**  REMARKS
**
*/
RxnMechanismEdgeClass::RxnMechanismEdgeClass(const RxnMechanismEdgeClass& data)
  : DataEdgeClass(data)
{
} 
 
/*F RxnMechanismEdgeClass(id,name,descr)  . . . . . . . . . . . . . . . constructor
**
**  DESCRIPTION
**    id: The ID of the object class
**    name: The name of the object class
**    descr: A text description of the object
**
**
**  REMARKS
**
*/
RxnMechanismEdgeClass::RxnMechanismEdgeClass(const int id, 
				 const String& name,
				 const String& descr)
  : DataEdgeClass(id,name,descr)
{
  SubClass = "Edge";
  EncodeDecodeClass = "MechanismEdge";
}
 
/*F out1 = print(out) . . . . . . . . . . . . . . . . . . . . RxnMechanismEdgeClass
**
**  DESCRIPTION
**    out1,out: The output buffer
**
**  REMARKS
**
*/
ostream& RxnMechanismEdgeClass::print(ostream& out) const
{
  DataEdgeClass::print(out);
  //PointerPrint(out,"  The Class: "," No Class Defined ",Class);
  // the rest
       
       return out;
}
 
/*F in1 = Read(in)  . . . . . . . . . . . . . . . . . . . . . RxnMechanismEdgeClass
**
**  DESCRIPTION
**    in,in1: The input buffer
**
**    This reads in the rest of the information (after the type
**    has been determined from the first line.  For the
**    base RxnMechanismEdgeClass, there is no further information.
**
**  REMARKS
**
*/
bool RxnMechanismEdgeClass::Read(istream& in, DataSetOfObjectsClass &set)
{
  bool result = DataEdgeClass::Read(in,set);
  //result = result && PointerClassRead(in,(DataObjectClass *&) Class,
  //COREOBJECTS_BASE_NAME,
  //set," No Class ");
  return result;
}
 
/*F CopyClone(objc) . . . . . . . . . . . . . . . . . . . . . RxnMechanismEdgeClass
**
**  DESCRIPTION
**    objc: The class to be copied
**
**  REMARKS
**
*/
void RxnMechanismEdgeClass::CopyClone(Identify *  objc)
{
  RxnMechanismEdgeClass *objcfull = (RxnMechanismEdgeClass *) objc;
  *this = *objcfull;
  //ParameterClass = (DataSetOfObjectsClass *) PointerClone(objcfull->ParameterClass);
}
/*F objc = Clone()  . . . . . . . . . . . . . . . . . . . . . RxnMechanismEdgeClass
**
**  DESCRIPTION
**    objc: The object class that was created
**
**  REMARKS
**
*/
Identify * RxnMechanismEdgeClass::Clone()
    {
      RxnMechanismEdgeClass* id = new RxnMechanismEdgeClass(*this);
      return (Identify *) id;
    }
/*F ans = EncodeThis(buffer)  . . . . . . . . . . . . . . . . RxnMechanismEdgeClass
**
**  DESCRIPTION
**    buffer: The buffer
**    ans: true if successful
**
**  REMARKS
**
*/
bool RxnMechanismEdgeClass::EncodeThis(CommBuffer& buffer)
{
  bool result = DataEdgeClass::EncodeThis(buffer);
  //result = result && PointerEncode(buffer,Class);
  // result = result && Encode(buffer,------);

  return result;
}
/*F ans = DecodeThis(buffer)  . . . . . . . . . . . . . . . . RxnMechanismEdgeClass
**
**  DESCRIPTION
**    buffer: The buffer
**    ans: true if successful
**
**  REMARKS
**
*/
bool RxnMechanismEdgeClass::DecodeThis(CommBuffer& buffer)
{
  bool result = DataEdgeClass::DecodeThis(buffer);
  //result = result && PointerDecode(buffer,(BaseDataObject *&) Class);
  //result = result && Decode(buffer,-----);

  return result;
}
/*F obj = BaseDataObjectExample() . . . . . . . . . . . . .  create an object
**
**  DESCRIPTION
**    obj: The created object
**
**    This function is used to create an empty instance of a object 
**    given the class.  This is used so that the virtual functions
**    of the object can be used.
**
**  REMARKS
**
*/
BaseDataObject * RxnMechanismEdgeClass::BaseDataObjectExample()
{ 
  BaseDataObject *obj = new RxnDataMechanismEdge();
  obj->SetType(Identification);
  return obj;
}
/*F ans = TopDecode(buffer,obj) . . . . . . . . . . . . . . . RxnMechanismEdgeClass
**
**  DESCRIPTION
**    buffer: The buffer 
**    obj: The object
**    ans: True if successful
**
**  REMARKS
**
*/
bool TopDecode(CommBuffer& buffer, RxnMechanismEdgeClass*& obj)
     {
     obj = new RxnMechanismEdgeClass;
     return obj->DecodeThis(buffer);
     }
/*F ans = TopDecode(buffer,obj) . . . . . . . . . . . . . . . RxnDataMechanismEdge
**
**  DESCRIPTION
**    buffer: The buffer 
**    obj: The object
**    ans: True if successful
**
**  REMARKS
**
*/
bool TopDecode(CommBuffer& buffer, RxnDataMechanismEdge*& obj)
     {
     obj = new RxnDataMechanismEdge;
     return obj->DecodeThis(buffer);
     }
/*S RxnDataMechanismGraph
 */ 
/*F RxnDataMechanismGraph()  . . . . . . . . . . . . . . . . . . . empty constructor
**
**  DESCRIPTION
**    
**  REMARKS
**
*/
RxnDataMechanismGraph::RxnDataMechanismGraph()
{
  Identification = MECHANISMGRAPH_GRAPH_ID;
  NameTag = MECHANISMGRAPH_GRAPH_NAME;
  SetType(Identification);
  String name("Object.");
  name.AppendToEnd(NameTag);
  EncodeDecodeClass = name;
} 
/*F RxnDataMechanismGraph(data)  . . . . . . . . . . . . . . . . .  copy constructor
**
**  DESCRIPTION
**    data: data to be copied
**
**  REMARKS
**
*/
RxnDataMechanismGraph::RxnDataMechanismGraph(const RxnDataMechanismGraph& data)
  : BaseDataGraph(data)
{
}
/*F Read(in,objc) . . . . . . . . . . . . . . . . . .  Read in RxnDataMechanismGraph
**
**  DESCRIPTION
**    in: The input stream
**    objc: The class definition
**
**  REMARKS
**
*/
bool RxnDataMechanismGraph::Read(istream& in, DataObjectClass* objc)
{
  StreamObjectInput str(in,' ');
  NameTag = str.ReadNext();
  return Read(in,objc,NameTag);
}
/*F Read(in,objc,name)  . . . . . . . . . . . . . . .  Read in RxnDataMechanismGraph
**
**  DESCRIPTION
**    in: The input stream
**    objc: The class definition
**    name: The name of the object (already assigned)
**
**  REMARKS
**
*/
bool RxnDataMechanismGraph::Read(istream& in, DataObjectClass* objc, const String& name)
{
  bool result = BaseDataGraph::Read(in,objc,name);
  
  return result;
}
 
/*F out1 = print(out) . . . . . . . . . . . . . . . . . . . .  RxnDataMechanismGraph
**
**  DESCRIPTION
**    out,out1: The output buffer
**
**  REMARKS
**
*/
ostream& RxnDataMechanismGraph::print(ostream& out) const
{
  BaseDataGraph::print(out);
  //PointerPrint(out,"The List of Parameters: ","No Parameters",Parameters);
  // The rest

  return out;
}
/*F obj = Clone() . . . . . . . . . . . . . . . . . . . . . . .RxnDataMechanismGraph
**
**  DESCRIPTION
**    obj: The copy
**
**  REMARKS
**
*/
Identify * RxnDataMechanismGraph::Clone()
{
  RxnDataMechanismGraph *obj = new RxnDataMechanismGraph(*this);
  return obj;
}
 
/*F CopyClone(obj)  . . . . . . . . . . . . . . . . . . . . . .RxnDataMechanismGraph
**
**  DESCRIPTION
**    obj: The object to be copied
**
**  REMARKS
**
*/
void RxnDataMechanismGraph::CopyClone(Identify * obj)
{
  RxnDataMechanismGraph *objfull = (RxnDataMechanismGraph *) obj;
  *this = *objfull;
  //Parameter = (BaseData... *) PointerClone(objfull->Parameter)
}
 
/*F ans = EncodeThis(buffer)  . . . . . . . . . . . . . . . .  RxnDataMechanismGraph
**
**  DESCRIPTION
**    buffer: The buffer
**    ans: True if successful
**
**  REMARKS
**
*/
bool RxnDataMechanismGraph::EncodeThis(CommBuffer& buffer)
{
  bool result = BaseDataGraph::EncodeThis(buffer);
  //result = result && ---.EncodeThis(buffer);
  //result = result && Encode(buffer,---);
  //result = result && PointerEncode(buffer,Parameters);

  return result;
}
/*F ans = DecodeThis(buffer)  . . . . . . . . . . . . . . . .  RxnDataMechanismGraph
**
**  DESCRIPTION
**    buffer: The buffer
**    ans: True if successful
**
**  REMARKS
**
*/
bool RxnDataMechanismGraph::DecodeThis(CommBuffer& buffer)
{
  bool result = BaseDataGraph::DecodeThis(buffer);
  // The rest

  return result;
}
 
 
/*S RxnMechanismGraphClass
 */
/*F RxnMechanismGraphClass() . . . . . . . . . . . . . . . . . . . empty constructor
**
**  DESCRIPTION
**
**  REMARKS
**
*/
RxnMechanismGraphClass::RxnMechanismGraphClass()
  : MoleculeNodeClass(NULL),
    ReactionNodeClass(NULL),
    EdgeClass(NULL)
{
  Identification = MECHANISMGRAPH_GRAPH_ID;
  NameTag = MECHANISMGRAPH_GRAPH_NAME;
  SubClass = "Graph";
  EncodeDecodeClass = NameTag;
} 
/*F RxnMechanismGraphClass(data) . . . . . . . . . . . . . . . . .  copy constructor
**
**  DESCRIPTION
**     data: The class to be copied
**
**  REMARKS
**
*/
RxnMechanismGraphClass::RxnMechanismGraphClass(const RxnMechanismGraphClass& data)
  : DataGraphClass(data)
{
  MoleculeNodeClass = (RxnMechanismNodeClass *) PointerClone(data.MoleculeNodeClass);
  ReactionNodeClass = (RxnMechanismNodeClass *) PointerClone(data.ReactionNodeClass);
  EdgeClass = (RxnMechanismEdgeClass *) PointerClone(data.EdgeClass);
} 
 
/*F RxnMechanismGraphClass(id,name,descr)  . . . . . . . . . . . . . . . constructor
**
**  DESCRIPTION
**    id: The ID of the object class
**    name: The name of the object class
**    descr: A text description of the object
**
**
**  REMARKS
**
*/
RxnMechanismGraphClass::RxnMechanismGraphClass(const int id, 
				 const String& name,
				 const String& descr)
  : DataGraphClass(id,name,descr),
    MoleculeNodeClass(NULL),
    ReactionNodeClass(NULL),
    EdgeClass(NULL)
{
  SubClass = "Graph";
  EncodeDecodeClass = "MechanismGraph";
}
 
/*F out1 = print(out) . . . . . . . . . . . . . . . . . . . . RxnMechanismGraphClass
**
**  DESCRIPTION
**    out1,out: The output buffer
**
**  REMARKS
**
*/
ostream& RxnMechanismGraphClass::print(ostream& out) const
{
  DataGraphClass::print(out);
  PointerPrint(out,"  The MoleculeNode Class: "," No Class Defined ",MoleculeNodeClass);
  PointerPrint(out,"  The ReactionNode Class: "," No Class Defined ",ReactionNodeClass);
  PointerPrint(out,"  The Edge Class: "," No Class Defined ",EdgeClass);
  return out;
}
 
/*F in1 = Read(in)  . . . . . . . . . . . . . . . . . . . . . RxnMechanismGraphClass
**
**  DESCRIPTION
**    in,in1: The input buffer
**
**    This reads in the rest of the information (after the type
**    has been determined from the first line.  For the
**    base RxnMechanismGraphClass, there is no further information.
**
**  REMARKS
**
*/
bool RxnMechanismGraphClass::Read(istream& in, DataSetOfObjectsClass &set)
{
  bool result = DataGraphClass::Read(in,set);
  result = result && PointerClassRead(in,(DataObjectClass *&) MoleculeNodeClass,
				      MECHANISMGRAPH_NODE_NAME,
				      set," No MoleculeNode Class ");
  result = result && PointerClassRead(in,(DataObjectClass *&) ReactionNodeClass,
				      MECHANISMGRAPH_NODE_NAME,
				      set," No ReactionNode Class ");
  result = result && PointerClassRead(in,(DataObjectClass *&) EdgeClass,
				      MECHANISMGRAPH_EDGE_NAME,
				      set," No Edge Class ");
  return result;
}
 
/*F CopyClone(objc) . . . . . . . . . . . . . . . . . . . . . RxnMechanismGraphClass
**
**  DESCRIPTION
**    objc: The class to be copied
**
**  REMARKS
**
*/
void RxnMechanismGraphClass::CopyClone(Identify *  objc)
{
  RxnMechanismGraphClass *objcfull = (RxnMechanismGraphClass *) objc;
  *this = *objcfull;
  MoleculeNodeClass = (RxnMechanismNodeClass *) PointerClone(objcfull->MoleculeNodeClass);
  ReactionNodeClass = (RxnMechanismNodeClass *) PointerClone(objcfull->ReactionNodeClass);
  EdgeClass         = (RxnMechanismEdgeClass *) PointerClone(objcfull->EdgeClass);
}
/*F objc = Clone()  . . . . . . . . . . . . . . . . . . . . . RxnMechanismGraphClass
**
**  DESCRIPTION
**    objc: The object class that was created
**
**  REMARKS
**
*/
Identify * RxnMechanismGraphClass::Clone()
    {
      RxnMechanismGraphClass* id = new RxnMechanismGraphClass(*this);
      return (Identify *) id;
    }
/*F ans = EncodeThis(buffer)  . . . . . . . . . . . . . . . . RxnMechanismGraphClass
**
**  DESCRIPTION
**    buffer: The buffer
**    ans: true if successful
**
**  REMARKS
**
*/
bool RxnMechanismGraphClass::EncodeThis(CommBuffer& buffer)
{
  bool result = DataGraphClass::EncodeThis(buffer);
  result = result && PointerEncode(buffer,MoleculeNodeClass);
  result = result && PointerEncode(buffer,ReactionNodeClass);
  result = result && PointerEncode(buffer,EdgeClass);
  return result;
}
/*F ans = DecodeThis(buffer)  . . . . . . . . . . . . . . . . RxnMechanismGraphClass
**
**  DESCRIPTION
**    buffer: The buffer
**    ans: true if successful
**
**  REMARKS
**
*/
bool RxnMechanismGraphClass::DecodeThis(CommBuffer& buffer)
{
  bool result = DataGraphClass::DecodeThis(buffer);
  result = result && PointerDecode(buffer,(BaseDataObject *&) MoleculeNodeClass);
  result = result && PointerDecode(buffer,(BaseDataObject *&) ReactionNodeClass);
  result = result && PointerDecode(buffer,(BaseDataObject *&) EdgeClass);
  return result;
}
RxnMechanismNodeClass *RxnMechanismGraphClass::getMoleculeNodeClass()
{
  return MoleculeNodeClass;
}
RxnMechanismNodeClass *RxnMechanismGraphClass::getReactionNodeClass()
{
  return ReactionNodeClass;
}
RxnMechanismEdgeClass *RxnMechanismGraphClass::getEdgeClass()
{
  return EdgeClass;
}
/*F obj = BaseDataObjectExample() . . . . . . . . . . . . .  create an object
**
**  DESCRIPTION
**    obj: The created object
**
**    This function is used to create an empty instance of a object 
**    given the class.  This is used so that the virtual functions
**    of the object can be used.
**
**  REMARKS
**
*/
BaseDataObject * RxnMechanismGraphClass::BaseDataObjectExample()
{ 
  BaseDataObject *obj = new RxnDataMechanismGraph();
  obj->SetType(Identification);
  return obj;
}
/*F ans = TopDecode(buffer,obj) . . . . . . . . . . . . . . . RxnMechanismGraphClass
**
**  DESCRIPTION
**    buffer: The buffer 
**    obj: The object
**    ans: True if successful
**
**  REMARKS
**
*/
bool TopDecode(CommBuffer& buffer, RxnMechanismGraphClass*& obj)
     {
     obj = new RxnMechanismGraphClass;
     return obj->DecodeThis(buffer);
     }
/*F ans = TopDecode(buffer,obj) . . . . . . . . . . . . . . . RxnDataMechanismGraph
**
**  DESCRIPTION
**    buffer: The buffer 
**    obj: The object
**    ans: True if successful
**
**  REMARKS
**
*/
bool TopDecode(CommBuffer& buffer, RxnDataMechanismGraph*& obj)
     {
     obj = new RxnDataMechanismGraph;
     return obj->DecodeThis(buffer);
     }
/*S BaseDataCreateMechanismGraph
 */ 
/*F RxnDataCreateMechanismGraph()  . . . . . . . . . . . . . . . . . . . empty constructor
**
**  DESCRIPTION
**    
**  REMARKS
**
*/
RxnDataCreateMechanismGraph::RxnDataCreateMechanismGraph()
  : MechanismS("Mechanism"),
    GraphClassNameS("GraphClassName")
{
  Identification = MECHANISMGRAPH_CREATEGRAPH_ID;
  NameTag = MECHANISMGRAPH_CREATEGRAPH_NAME;
  SetType(Identification);
  String name("Object.");
  name.AppendToEnd(NameTag);
  EncodeDecodeClass = name;
} 
/*F RxnDataCreateMechanismGraph(data)  . . . . . . . . . . . . . . . . .  copy constructor
**
**  DESCRIPTION
**    data: data to be copied
**
**  REMARKS
**
*/
RxnDataCreateMechanismGraph::RxnDataCreateMechanismGraph(const RxnDataCreateMechanismGraph& data)
  : BaseDataAlgorithmOperation(data),
    MechanismS(data.MechanismS),
    GraphClassNameS(data.GraphClassNameS)
{
}
/*F Read(in,objc) . . . . . . . . . . . . . . . . . .  Read in RxnDataCreateMechanismGraph
**
**  DESCRIPTION
**    in: The input stream
**    objc: The class definition
**
**  REMARKS
**
*/
bool RxnDataCreateMechanismGraph::Read(istream& in, DataObjectClass* objc)
{
  StreamObjectInput str(in,' ');
  NameTag = str.ReadNext();
  return Read(in,objc,NameTag);
}
/*F Read(in,objc,name)  . . . . . . . . . . . . . . .  Read in RxnDataCreateMechanismGraph
**
**  DESCRIPTION
**    in: The input stream
**    objc: The class definition
**    name: The name of the object (already assigned)
**
**  REMARKS
**
*/
bool RxnDataCreateMechanismGraph::Read(istream& in, DataObjectClass* objc, const String& name)
{
  bool result = BaseDataAlgorithmOperation::Read(in,objc,name);
  
  return result;
}
 
/*F out1 = print(out) . . . . . . . . . . . . . . . . . . . .  RxnDataCreateMechanismGraph
**
**  DESCRIPTION
**    out,out1: The output buffer
**
**  REMARKS
**
*/
ostream& RxnDataCreateMechanismGraph::print(ostream& out) const
{
  BaseDataAlgorithmOperation::print(out);
  out << "Mechanism Name Parameter:     " << MechanismS << endl;
  out << "Graph Class Names:            " << GraphClassNameS << endl;
  return out;
}
/*F obj = Clone() . . . . . . . . . . . . . . . . . . . . . . .RxnDataCreateMechanismGraph
**
**  DESCRIPTION
**    obj: The copy
**
**  REMARKS
**
*/
Identify * RxnDataCreateMechanismGraph::Clone()
{
  RxnDataCreateMechanismGraph *obj = new RxnDataCreateMechanismGraph(*this);
  return obj;
}
 
/*F CopyClone(obj)  . . . . . . . . . . . . . . . . . . . . . .RxnDataCreateMechanismGraph
**
**  DESCRIPTION
**    obj: The object to be copied
**
**  REMARKS
**
*/
void RxnDataCreateMechanismGraph::CopyClone(Identify * obj)
{
  RxnDataCreateMechanismGraph *objfull = (RxnDataCreateMechanismGraph *) obj;
  *this = *objfull;
  //Parameter = (BaseData... *) PointerClone(objfull->Parameter)
}
 
/*F ans = EncodeThis(buffer)  . . . . . . . . . . . . . . . .  RxnDataCreateMechanismGraph
**
**  DESCRIPTION
**    buffer: The buffer
**    ans: True if successful
**
**  REMARKS
**
*/
bool RxnDataCreateMechanismGraph::EncodeThis(CommBuffer& buffer)
{
  bool result = BaseDataAlgorithmOperation::EncodeThis(buffer);
  result = result && Encode(buffer,MechanismS);
  result = result && Encode(buffer,GraphClassNameS);
  //result = result && ---.EncodeThis(buffer);
  //result = result && PointerEncode(buffer,Parameters);

  return result;
}
/*F ans = DecodeThis(buffer)  . . . . . . . . . . . . . . . .  RxnDataCreateMechanismGraph
**
**  DESCRIPTION
**    buffer: The buffer
**    ans: True if successful
**
**  REMARKS
**
*/
bool RxnDataCreateMechanismGraph::DecodeThis(CommBuffer& buffer)
{
  bool result = BaseDataAlgorithmOperation::DecodeThis(buffer);
  result = result && Decode(buffer,MechanismS);
  result = result && Decode(buffer,GraphClassNameS);
  return result;
}
/*F ans = SetUpAlgorithms(instances,instancesclass,run,runclass)  . algorithm
**
**  DESCRIPTION
**    instances: The set of instances
**    instancesclass: The set of instance object classes
**    run: The algorithm run information
**    runclass: The run class
**    
**  REMARKS
**
*/
bool RxnDataCreateMechanismGraph::SetUpAlgorithms(BaseDataSetOfInstances *instances,
				       DataSetOfInstancesClass *instancesclass,
				       BaseDataAlgorithmRun *run,
				       DataAlgorithmRunClass *runclass)
{
  return true;
}
/*F ans = CheckInput(instances,instancesclass,run,runclass) . . . . algorithm
**
**  DESCRIPTION
**    instances: The set of instances
**    instancesclass: The set of instance object classes
**    run: The algorithm run information
**    runclass: The run class
**
**  REMARKS
**
*/
bool RxnDataCreateMechanismGraph::CheckInput(BaseDataSetOfInstances *instances,
					     DataSetOfInstancesClass *instancesclass,
					     BaseDataAlgorithmRun *run,
					     DataAlgorithmRunClass *runclass)
{
  bool result = true;
  result = result && CheckInputVariable(MechanismS,"Mechanism Name",run);
  result = result && CheckInputVariable(GraphClassNameS,"Node and Edge Classes",run);
  return result;
}
/*F ans = SetUpInput(instances,instancesclass,run,runclass) . . . . algorithm
**
**  DESCRIPTION
**    instances: The set of instances
**    instancesclass: The set of instance object classes
**    run: The algorithm run information
**    runclass: The run class
**    
**  REMARKS
**
*/
bool RxnDataCreateMechanismGraph::SetUpInput(BaseDataSetOfInstances *instances,
				  DataSetOfInstancesClass *instancesclass,
				  BaseDataAlgorithmRun *run,
				  DataAlgorithmRunClass *runclass)
{
  bool result = true;
  BaseDataString *InstanceS = (BaseDataString *) run->ParameterValue(MechanismS);
  if(instances->InstanceInSet(InstanceS->getString())) {
    BaseDataInstance *instance = instances->GetInstance(InstanceS->getString());
    if(instance->IsInList("Mechanism")) {
      Mechanism = (RxnDataMechanism *) instance->GetObject("Mechanism");
      GraphClassName = (BaseDataString *) run->ParameterValue(GraphClassNameS);
      GraphClassS    = GraphClassName->getString();
      DataSetOfObjectsClass *classes = instancesclass->PointerToAllowedClasses();
      if(classes->IsInList(GraphClassS)) {
	GraphClass = (RxnMechanismGraphClass *) classes->GetObjectClass(GraphClassS);
	Graph      = (RxnDataMechanismGraph *) GraphClass->BaseDataObjectExample();
	Graph->NameTag = "MechanismGraph";
	instance->AddObject(Graph);
	delete Graph;
	Graph = (RxnDataMechanismGraph *) instance->GetObject("MechanismGraph");
	
	MoleculeNodeClass = (RxnMechanismNodeClass *) GraphClass->getMoleculeNodeClass();
	ReactionNodeClass = (RxnMechanismNodeClass *) GraphClass->getReactionNodeClass();
	EdgeClass         = (RxnMechanismEdgeClass *) GraphClass->getEdgeClass();
      } else {
	cerr << "The Graph Class '" << GraphClassS << "' was not found in list of classes" << endl;
	result = false;
      }
    } else {
      cerr << "'Mechanism' not found in instance '" << instance->NameTag << "'" << endl;
      result = false;
    }
  } else {
    cerr << "'" << InstanceS->getString() << "' instance not found" << endl;
    result = false;
  }
  return result;
}
/*F ans = Calculate(instances,instancesclass,run,runclass)  . . . . algorithm
**
**  DESCRIPTION
**    instances: The set of instances
**    instancesclass: The set of instance object classes
**    run: The algorithm run information
**    runclass: The run class
**    
**  REMARKS
**
*/
bool RxnDataCreateMechanismGraph::Calculate(BaseDataSetOfInstances *instances,
					    DataSetOfInstancesClass *instancesclass,
					    BaseDataAlgorithmRun *run,
					    DataAlgorithmRunClass *runclass)
{
  bool result = true;
  result = result && AddMechanismNodes(MoleculeNodeClass,ReactionNodeClass);
  unsigned int mechtype = Mechanism->GetType();
  RxnMechanismClass *mechclass = (RxnMechanismClass *) instancesclass->PointerToAllowedClasses()->GetObjectClass(mechtype);
  result = result && AddMechanismEdges(EdgeClass,mechclass,instances,instancesclass);
  return result;
}
/*F ans = AddMechanismNodes()  . . . . add mechanism nodes
**
**  DESCRIPTION
**    
**  REMARKS
**
*/
bool RxnDataCreateMechanismGraph::AddMechanismNodes(RxnMechanismNodeClass *moleculenode,
						    RxnMechanismNodeClass *reactionnode)
{
  bool result = true;
  ObjectList<String>::iterator name;
  ObjectList<String> molnames = Mechanism->getMoleculeNames().GetKeyWords();
  for(name = molnames.begin(); name != molnames.end();name++)
    {
      BaseDataNode *node = (BaseDataNode *) moleculenode->BaseDataObjectExample();
      node->NameTag = *name;
      String nodename = Graph->addNode((BaseDataNode *) node);
    }
  /*
  ObjectList<String> rxnnames = Mechanism->getReactionNames().GetKeyWords();
  for(name = rxnnames.begin(); name != rxnnames.end(); name++)
    {
      BaseDataNode *node = (BaseDataNode *) moleculenode->BaseDataObjectExample();
      node->NameTag = *name;
      String nodename = Graph->addNode((BaseDataNode *) node);
  */

  return result;
}
/*F ans = AddMechanismEdges()  . . . . add mechanism edges
**
**  DESCRIPTION
**    This routine adds edges between molecules.
**  REMARKS
**
*/
bool RxnDataCreateMechanismGraph::AddMechanismEdges(RxnMechanismEdgeClass *edgeclass,
						    RxnMechanismClass *mechclass,
						    BaseDataSetOfInstances *instances,
						    DataSetOfInstancesClass *instancesclass)
{
  bool result = true;
  Graph->setAllowMultipleEdges(true);
  ObjectList<String> rxnnames = Mechanism->getReactionNames().GetKeyWords();
  ObjectList<String>::iterator name;
  for(name = rxnnames.begin(); name != rxnnames.end(); name++)
    {
      cout << "Add Reaction        " << *name << endl;
      RxnDataReactionSummary *summary = (RxnDataReactionSummary *) Mechanism->getReactionSummary(*name);
      RxnDataReaction *rxn = Mechanism->getReaction(summary->getReactionName(),
						    mechclass->getReactionClass(),
						    instances,instancesclass);
      /*
      ObjectList<String>::iterator molname;
      BaseDataKeySet reactantkeys = rxn->getReactantNames();
      ObjectListString reactants = reactantkeys.GetKeyWords();
      for(molname = reactants.begin(); molname != reactants.end(); molname++)
	{
	  String edgename = Graph->addEdge(*molname,*name,GraphClass);
	}
      BaseDataKeySet productkeys = rxn->getProductNames();
      ObjectListString products = productkeys.GetKeyWords();

      for(molname = products.begin(); molname != products.end(); molname++)
	{
	  String edgename = Graph->addEdge(*name,*molname,GraphClass);
	}
      */
      ObjectList<String>::iterator reactname,prodname;
      BaseDataKeySet reactantkeys = rxn->getReactantNames();
      ObjectListString reactants = reactantkeys.GetKeyWords();
      for(reactname = reactants.begin(); reactname != reactants.end(); reactname++)
	{
	  BaseDataKeySet productkeys = rxn->getProductNames();
	  ObjectListString products = productkeys.GetKeyWords();
	  
	  for(prodname = products.begin(); prodname != products.end(); prodname++)
	    {
	      String edgename = Graph->addEdge(*reactname,*prodname,GraphClass);
	      RxnDataMechanismEdge *e = (RxnDataMechanismEdge *) Graph->getEdge(edgename);
	      e->Name = rxn->NameTag;
	      e->reverseReaction = true;
	      if(rxn->IsInList("Reverse")) {
		RxnDataReactionRates *rate = (RxnDataReactionRates *) rxn->GetObject("Reverse");
		RxnReactionRatesClass *rclass = (RxnReactionRatesClass *) 
		  instancesclass->PointerToAllowedClasses()->GetObjectClass(rate->GetType());
		double r = rate->getArrheniusValue(rclass);
		if(r == 0.0)
		  e->reverseReaction = false;
	      } else {
		e->reverseReaction = false;
	      }
	    }
	}      
    }
  
  return result;
}
/*F ans = WriteOutputValues(instances,instancesclass,run,runclass)  algorithm
**
**  DESCRIPTION
**    instances: The set of instances
**    instancesclass: The set of instance object classes
**    run: The algorithm run information
**    runclass: The run class
**    
**  REMARKS
**
*/
bool RxnDataCreateMechanismGraph::WriteOutputValues(BaseDataSetOfInstances *instances,
					 DataSetOfInstancesClass *instancesclass,
					 BaseDataAlgorithmRun *run,
					 DataAlgorithmRunClass *runclass)
{
  bool result = true;
  return result;
}
/*F ans = ConcludeRun(instances,instancesclass,run,runclass)  . . . algorithm
**
**  DESCRIPTION
**    instances: The set of instances
**    instancesclass: The set of instance object classes
**    run: The algorithm run information
**    runclass: The run class
**    
**  REMARKS
**
*/
bool RxnDataCreateMechanismGraph::ConcludeRun(BaseDataSetOfInstances *instances,
				   DataSetOfInstancesClass *instancesclass,
				   BaseDataAlgorithmRun *run,
				   DataAlgorithmRunClass *runclass)
{
  bool result = true;
//  delete something
  return result;
}
 
 
 
/*S RxnCreateMechanismGraphClass
 */
/*F RxnCreateMechanismGraphClass() . . . . . . . . . . . . . . . . . . . empty constructor
**
**  DESCRIPTION
**
**  REMARKS
**
*/
RxnCreateMechanismGraphClass::RxnCreateMechanismGraphClass()
{
  Identification = MECHANISMGRAPH_CREATEGRAPH_ID;
  NameTag = MECHANISMGRAPH_CREATEGRAPH_NAME;
  SubClass = "AlgorithmOperation";
  EncodeDecodeClass = NameTag;
} 
/*F RxnCreateMechanismGraphClass(data) . . . . . . . . . . . . . . . . .  copy constructor
**
**  DESCRIPTION
**     data: The class to be copied
**
**  REMARKS
**
*/
RxnCreateMechanismGraphClass::RxnCreateMechanismGraphClass(const RxnCreateMechanismGraphClass& data)
  : DataAlgorithmOperationClass(data)
{
} 
 
/*F RxnCreateMechanismGraphClass(id,name,descr)  . . . . . . . . . . . . . . . constructor
**
**  DESCRIPTION
**    id: The ID of the object class
**    name: The name of the object class
**    descr: A text description of the object
**
**
**  REMARKS
**
*/
RxnCreateMechanismGraphClass::RxnCreateMechanismGraphClass(const int id, 
				 const String& name,
				 const String& descr)
  : DataAlgorithmOperationClass(id,name,descr)
{
  SubClass = "AlgorithmOperation";
  EncodeDecodeClass = "CreateMechanismGraph";
}
 
/*F out1 = print(out) . . . . . . . . . . . . . . . . . . . . RxnCreateMechanismGraphClass
**
**  DESCRIPTION
**    out1,out: The output buffer
**
**  REMARKS
**
*/
ostream& RxnCreateMechanismGraphClass::print(ostream& out) const
{
  DataAlgorithmOperationClass::print(out);
  //PointerPrint(out,"  The Class: "," No Class Defined ",Class);
  // the rest
       
       return out;
}
 
/*F in1 = Read(in)  . . . . . . . . . . . . . . . . . . . . . RxnCreateMechanismGraphClass
**
**  DESCRIPTION
**    in,in1: The input buffer
**
**    This reads in the rest of the information (after the type
**    has been determined from the first line.  For the
**    base RxnCreateMechanismGraphClass, there is no further information.
**
**  REMARKS
**
*/
bool RxnCreateMechanismGraphClass::Read(istream& in, DataSetOfObjectsClass &set)
{
  bool result = DataAlgorithmOperationClass::Read(in,set);
  //result = result && PointerClassRead(in,(DataObjectClass *&) Class,
  //COREOBJECTS_BASE_NAME,
  //set," No Class ");
  return result;
}
 
/*F CopyClone(objc) . . . . . . . . . . . . . . . . . . . . . RxnCreateMechanismGraphClass
**
**  DESCRIPTION
**    objc: The class to be copied
**
**  REMARKS
**
*/
void RxnCreateMechanismGraphClass::CopyClone(Identify *  objc)
{
  RxnCreateMechanismGraphClass *objcfull = (RxnCreateMechanismGraphClass *) objc;
  *this = *objcfull;
  //ParameterClass = (DataSetOfObjectsClass *) PointerClone(objcfull->ParameterClass);
}
/*F objc = Clone()  . . . . . . . . . . . . . . . . . . . . . RxnCreateMechanismGraphClass
**
**  DESCRIPTION
**    objc: The object class that was created
**
**  REMARKS
**
*/
Identify * RxnCreateMechanismGraphClass::Clone()
    {
      RxnCreateMechanismGraphClass* id = new RxnCreateMechanismGraphClass(*this);
      return (Identify *) id;
    }
/*F ans = EncodeThis(buffer)  . . . . . . . . . . . . . . . . RxnCreateMechanismGraphClass
**
**  DESCRIPTION
**    buffer: The buffer
**    ans: true if successful
**
**  REMARKS
**
*/
bool RxnCreateMechanismGraphClass::EncodeThis(CommBuffer& buffer)
{
  bool result = DataAlgorithmOperationClass::EncodeThis(buffer);
  //result = result && PointerEncode(buffer,Class);
  // result = result && Encode(buffer,------);

  return result;
}
/*F ans = DecodeThis(buffer)  . . . . . . . . . . . . . . . . RxnCreateMechanismGraphClass
**
**  DESCRIPTION
**    buffer: The buffer
**    ans: true if successful
**
**  REMARKS
**
*/
bool RxnCreateMechanismGraphClass::DecodeThis(CommBuffer& buffer)
{
  bool result = DataAlgorithmOperationClass::DecodeThis(buffer);
  //result = result && PointerDecode(buffer,(BaseDataObject *&) Class);
  //result = result && Decode(buffer,-----);

  return result;
}
/*F obj = BaseDataObjectExample() . . . . . . . . . . . . .  create an object
**
**  DESCRIPTION
**    obj: The created object
**
**    This function is used to create an empty instance of a object 
**    given the class.  This is used so that the virtual functions
**    of the object can be used.
**
**  REMARKS
**
*/
BaseDataObject * RxnCreateMechanismGraphClass::BaseDataObjectExample()
{ 
  BaseDataObject *obj = new RxnDataCreateMechanismGraph();
  obj->SetType(Identification);
  return obj;
}
/*F ans = TopDecode(buffer,obj) . . . . . . . . . . . . . . . RxnCreateMechanismGraphClass
**
**  DESCRIPTION
**    buffer: The buffer 
**    obj: The object
**    ans: True if successful
**
**  REMARKS
**
*/
bool TopDecode(CommBuffer& buffer, RxnCreateMechanismGraphClass*& obj)
     {
     obj = new RxnCreateMechanismGraphClass;
     return obj->DecodeThis(buffer);
     }
/*F ans = TopDecode(buffer,obj) . . . . . . . . . . . . . . . RxnDataCreateMechanismGraph
**
**  DESCRIPTION
**    buffer: The buffer 
**    obj: The object
**    ans: True if successful
**
**  REMARKS
**
*/
bool TopDecode(CommBuffer& buffer, RxnDataCreateMechanismGraph*& obj)
     {
     obj = new RxnDataCreateMechanismGraph;
     return obj->DecodeThis(buffer);
     }
/*S BaseDataMechanismGraphReduction
 */ 
/*F BaseDataMechanismGraphReduction()  . . . . . . . . . . . . . . . . . . . empty constructor
**
**  DESCRIPTION
**    
**  REMARKS
**
*/
BaseDataMechanismGraphReduction::BaseDataMechanismGraphReduction()
  : MechanismInstanceNameS("Mechanism"),
    StandardMoleculeSummaryS("StandardMoleculeSummary"),
    MechanismGraphS("MechanismGraph"),
    LeavesS("Leaves"),
    findLeaves(false),
    allowReverse(false),
    iterate(false)
{
  Identification = MECHANISMGRAPH_REDUCTION_ID;
  NameTag = MECHANISMGRAPH_REDUCTION_NAME;
  SetType(Identification);
  String name("Object.");
  name.AppendToEnd(NameTag);
  EncodeDecodeClass = name;
} 
/*F BaseDataMechanismGraphReduction(data)  . . . . . . . . . . . . . . . . .  copy constructor
**
**  DESCRIPTION
**    data: data to be copied
**
**  REMARKS
**
*/
BaseDataMechanismGraphReduction::BaseDataMechanismGraphReduction(const BaseDataMechanismGraphReduction& data)
  : BaseDataAlgorithmOperation(data),
    MechanismInstanceNameS(data.MechanismInstanceNameS),
    StandardMoleculeSummaryS(data.StandardMoleculeSummaryS),
    MechanismGraphS(data.MechanismGraphS),
    LeavesS(data.LeavesS),
    findLeaves(data.findLeaves),
    allowReverse(data.allowReverse),
    iterate(data.iterate)
{
}
/*F Read(in,objc) . . . . . . . . . . . . . . . . . .  Read in BaseDataMechanismGraphReduction
**
**  DESCRIPTION
**    in: The input stream
**    objc: The class definition
**
**  REMARKS
**
*/
bool BaseDataMechanismGraphReduction::Read(istream& in, DataObjectClass* objc)
{
  StreamObjectInput str(in,' ');
  NameTag = str.ReadNext();
  return Read(in,objc,NameTag);
}
/*F Read(in,objc,name)  . . . . . . . . . . . . . . .  Read in BaseDataMechanismGraphReduction
**
**  DESCRIPTION
**    in: The input stream
**    objc: The class definition
**    name: The name of the object (already assigned)
**
**  REMARKS
**
*/
bool BaseDataMechanismGraphReduction::Read(istream& in, DataObjectClass* objc, const String& name)
{
  bool result = BaseDataAlgorithmOperation::Read(in,objc,name);
  
  return result;
}
 
/*F out1 = print(out) . . . . . . . . . . . . . . . . . . . .  BaseDataMechanismGraphReduction
**
**  DESCRIPTION
**    out,out1: The output buffer
**
**  REMARKS
**
*/
ostream& BaseDataMechanismGraphReduction::print(ostream& out) const
{
  BaseDataAlgorithmOperation::print(out);
  //PointerPrint(out,"The List of Parameters: ","No Parameters",Parameters);
  // The rest

  return out;
}
/*F obj = Clone() . . . . . . . . . . . . . . . . . . . . . . .BaseDataMechanismGraphReduction
**
**  DESCRIPTION
**    obj: The copy
**
**  REMARKS
**
*/
Identify * BaseDataMechanismGraphReduction::Clone()
{
  BaseDataMechanismGraphReduction *obj = new BaseDataMechanismGraphReduction(*this);
  return obj;
}
 
/*F CopyClone(obj)  . . . . . . . . . . . . . . . . . . . . . .BaseDataMechanismGraphReduction
**
**  DESCRIPTION
**    obj: The object to be copied
**
**  REMARKS
**
*/
void BaseDataMechanismGraphReduction::CopyClone(Identify * obj)
{
  BaseDataMechanismGraphReduction *objfull = (BaseDataMechanismGraphReduction *) obj;
  *this = *objfull;
  //Parameter = (BaseData... *) PointerClone(objfull->Parameter)
}
 
/*F ans = EncodeThis(buffer)  . . . . . . . . . . . . . . . .  BaseDataMechanismGraphReduction
**
**  DESCRIPTION
**    buffer: The buffer
**    ans: True if successful
**
**  REMARKS
**
*/
bool BaseDataMechanismGraphReduction::EncodeThis(CommBuffer& buffer)
{
  bool result = BaseDataAlgorithmOperation::EncodeThis(buffer);
  //result = result && ---.EncodeThis(buffer);
  result = result && Encode(buffer,MechanismInstanceNameS);
  result = result && Encode(buffer,StandardMoleculeSummaryS);
  result = result && Encode(buffer,MechanismGraphS);
  result = result && Encode(buffer,LeavesS);
  //result = result && PointerEncode(buffer,Parameters);

  return result;
}
/*F ans = DecodeThis(buffer)  . . . . . . . . . . . . . . . .  BaseDataMechanismGraphReduction
**
**  DESCRIPTION
**    buffer: The buffer
**    ans: True if successful
**
**  REMARKS
**
*/
bool BaseDataMechanismGraphReduction::DecodeThis(CommBuffer& buffer)
{
  bool result = BaseDataAlgorithmOperation::DecodeThis(buffer);
  result = result && Decode(buffer,MechanismInstanceNameS);
  result = result && Decode(buffer,StandardMoleculeSummaryS);
  result = result && Decode(buffer,MechanismGraphS);
  result = result && Decode(buffer,LeavesS);

  return result;
}
/*F ans = SetUpAlgorithms(instances,instancesclass,run,runclass)  . algorithm
**
**  DESCRIPTION
**    instances: The set of instances
**    instancesclass: The set of instance object classes
**    run: The algorithm run information
**    runclass: The run class
**    
**  REMARKS
**
*/
bool BaseDataMechanismGraphReduction::SetUpAlgorithms(BaseDataSetOfInstances *instances,
				       DataSetOfInstancesClass *instancesclass,
				       BaseDataAlgorithmRun *run,
				       DataAlgorithmRunClass *runclass)
{
  return true;
}
/*F ans = CheckInput(instances,instancesclass,run,runclass) . . . . algorithm
**
**  DESCRIPTION
**    instances: The set of instances
**    instancesclass: The set of instance object classes
**    run: The algorithm run information
**    runclass: The run class
**
**  REMARKS
**
*/
bool BaseDataMechanismGraphReduction::CheckInput(BaseDataSetOfInstances *instances,
				  DataSetOfInstancesClass *instancesclass,
				  BaseDataAlgorithmRun *run,
				  DataAlgorithmRunClass *runclass)
{
  bool result = true;
  result = result && CheckInputVariable(MechanismInstanceNameS,"Mechanism Instance Name of this description",run);
  result = result && CheckInputVariable(StandardMoleculeSummaryS,"List of Molecules from base mechanism",run);
  return result;
}
/*F ans = SetUpInput(instances,instancesclass,run,runclass) . . . . algorithm
**
**  DESCRIPTION
**    instances: The set of instances
**    instancesclass: The set of instance object classes
**    run: The algorithm run information
**    runclass: The run class
**    
**  REMARKS
**
*/
bool BaseDataMechanismGraphReduction::SetUpInput(BaseDataSetOfInstances *instances,
				  DataSetOfInstancesClass *instancesclass,
				  BaseDataAlgorithmRun *run,
				  DataAlgorithmRunClass *runclass)
{
  bool result = true;
  BaseDataString *MechanismInstanceName = (BaseDataString *) run->ParameterValue(MechanismInstanceNameS);
  StandardMoleculeSummary = (RxnDataMoleculeSummarySet *) run->ParameterValue(StandardMoleculeSummaryS);
  if(instances->InstanceInSet(MechanismInstanceName->getString())) {
    Instance = instances->GetInstance(MechanismInstanceName->getString());
    if(Instance->IsInList(MechanismGraphS)) {
      MechanismGraph = (RxnDataMechanismGraph *) Instance->GetObject(MechanismGraphS)->Clone();
      if(run->AlgorithmSummary.KeyWordInList("FindLeaves")) {
	findLeaves = true;
      }
      if(run->AlgorithmSummary.KeyWordInList("Iterate")){
	iterate = true;
      }
      if(run->AlgorithmSummary.KeyWordInList("AllowReverse")){
	allowReverse = true;
      }
    } else {
      cerr << "Mechanism within instance '" << MechanismInstanceName->getString() << "' (" << MechanismGraphS << ") not found" << endl;
      result = false;
    }
  } else {
    cerr << "Instance: '" << MechanismInstanceName->getString() << "' not found" << endl;
    result = false;
  }
  return result;
}
/*F ans = Calculate(instances,instancesclass,run,runclass)  . . . . algorithm
**
**  DESCRIPTION
**    instances: The set of instances
**    instancesclass: The set of instance object classes
**    run: The algorithm run information
**    runclass: The run class
**    
**  REMARKS
**
*/
bool BaseDataMechanismGraphReduction::Calculate(BaseDataSetOfInstances *instances,
				 DataSetOfInstancesClass *instancesclass,
				 BaseDataAlgorithmRun *run,
				 DataAlgorithmRunClass *runclass)
{
  bool result = true;
  if(findLeaves) { 
    cout << "BaseDataMechanismGraphReduction" << endl;
    String LevelBaseNameS("ReduceLevel");
    String LevelListS("LevelList");

    BaseDataKeyWords *levels = new BaseDataKeyWords();
    String totalname(LevelBaseNameS);
    totalname.AppendToEnd("Total");
    levels->NameTag = totalname;
    BaseDataKeyWords *LevelList = new BaseDataKeyWords();
    LevelList->NameTag = LevelListS;
    FindLeaves();
    unsigned int level = 0;
    if(iterate) {
      while(Leaves->SizeOf() > 0) {
	cout << "=========== Level " << level << " Nodes To Eliminate" << endl;
	Leaves->NameTag = PositveIntegerToString(level,LevelBaseNameS,2);
	Leaves->print(cout);
	cout << endl;
	levels->AddKeyWords(*Leaves);
	Instance->AddObject(Leaves);
	LevelList->AddKeyWord(Leaves->NameTag);
	EliminateNodes(MechanismGraph,Leaves);
	delete Leaves;
	FindLeaves();
	level++;
      }
    } else {
	cout << "=========== Level " << level << " Nodes To Eliminate" << endl;
	Leaves->NameTag = PositveIntegerToString(level,LevelBaseNameS,2);
	Leaves->print(cout);
	cout << endl;
	levels->AddKeyWords(*Leaves);
	Instance->AddObject(Leaves);
	EliminateNodes(MechanismGraph,Leaves);
    }
    Instance->AddObject(levels);
    Instance->AddObject(LevelList);
    delete levels;
    delete LevelList;
  }
  return result;
}
void BaseDataMechanismGraphReduction::FindLeaves() 
{
  cout << "BaseDataMechanismGraphReduction::FindLeaves" << endl;
  BaseDataSetOfObjects *nodes = MechanismGraph->getNodes();
  ObjectList<String> nodenamelist = nodes->ListOfObjectNames();
  BaseDataKeyWords *nodenames = new BaseDataKeyWords(nodenamelist);
  //cout << "Node Names: ";
  //nodenames->print(cout);
  //cout << endl;
  //cout << "Base Molecules: ";
  //StandardMoleculeSummary->print(cout);
  //cout << endl;
  //cout << "Mechanism Graph" << endl;
  //MechanismGraph->print(cout);
  //cout << endl;
  Leaves = GetLeaves(MechanismGraph, nodenames);
}

BaseDataKeyWords *BaseDataMechanismGraphReduction::GetLeaves(BaseDataGraph *graph, BaseDataKeyWords *nodes)
{
  BaseDataKeyWords *leaves = new BaseDataKeyWords();

  ObjectList<String> names = nodes->GetKeyWords();
  ObjectList<String>::iterator name;
  for(name = names.begin();name != names.end();name++) {
    cout << "Node: '" << *name << "'" << endl;
    if(!StandardMoleculeSummary->IsInList(*name)) {
      cout << "Get Edges" << endl;
      ObjectList<String> edges = graph->getNeighboredEdges(*name);
      bool leaf = true;
      ObjectList<String>::iterator edge = edges.begin();
      while(leaf && edge != edges.end()) {
	RxnDataMechanismEdge *e = (RxnDataMechanismEdge *) graph->getEdge(*edge);
	cout << "Check Reaction: " << e->Name << " Node1" << e->getNode1() << 
	  " Node2: " << e->getNode2() << endl;
	String edgename = e->getNode1();
	if(e->getNode1() == *name) {
	  leaf = false;
	} else if(e->reverseReaction) {
	  cout << "Reaction: " << e->Name << " has a reverse for " << *name << endl;
	  if(allowReverse)
	    leaf = false;
	  else
	    cout << "      (But reverse reaction not used)" << endl;
	}
	edge++;
      }
      if(leaf) {
	leaves->AddKeyWord(*name);
	cout << "Node: '" << *name << "' is a Leaf node" << endl;
	//for(edge=edges.begin();edge != edges.end();edge++) {
	//RxnDataMechanismEdge *e = (RxnDataMechanismEdge *) graph->getEdge(*edge);
	  //cout << "Leaf Reaction: '" << e->Name << "'" << endl;
	//}
      }
    } else {
      cout << "A Base Mechanism Molecule: '" << *name << "'" << endl;
    }
  }
  cout << "Done Checking for Leaves" << endl;
  return leaves;
}
void BaseDataMechanismGraphReduction::EliminateNodes(BaseDataGraph *graph, BaseDataKeyWords *nodes) {
  cout << "Deleting Nodes" << endl;
  ObjectList<String> names = nodes->GetKeyWords();
  ObjectList<String>::iterator name;
  for(name = names.begin();name != names.end();name++) {
    graph->delNode(*name);
  }
}
/*F ans = WriteOutputValues(instances,instancesclass,run,runclass)  algorithm
**
**  DESCRIPTION
**    instances: The set of instances
**    instancesclass: The set of instance object classes
**    run: The algorithm run information
**    runclass: The run class
**    
**  REMARKS
**
*/
bool BaseDataMechanismGraphReduction::WriteOutputValues(BaseDataSetOfInstances *instances,
					 DataSetOfInstancesClass *instancesclass,
					 BaseDataAlgorithmRun *run,
					 DataAlgorithmRunClass *runclass)
{
  bool result = true;
  
//  run->AddParameter(ctree);

  return result;
}
/*F ans = ConcludeRun(instances,instancesclass,run,runclass)  . . . algorithm
**
**  DESCRIPTION
**    instances: The set of instances
**    instancesclass: The set of instance object classes
**    run: The algorithm run information
**    runclass: The run class
**    
**  REMARKS
**
*/
bool BaseDataMechanismGraphReduction::ConcludeRun(BaseDataSetOfInstances *instances,
				   DataSetOfInstancesClass *instancesclass,
				   BaseDataAlgorithmRun *run,
				   DataAlgorithmRunClass *runclass)
{
  bool result = true;
//  delete something
  return result;
}
 
 
 
/*S DataMechanismGraphReductionClass
 */
/*F DataMechanismGraphReductionClass() . . . . . . . . . . . . . . . . . . . empty constructor
**
**  DESCRIPTION
**
**  REMARKS
**
*/
DataMechanismGraphReductionClass::DataMechanismGraphReductionClass()
{
  Identification = MECHANISMGRAPH_REDUCTION_ID;
  NameTag = MECHANISMGRAPH_REDUCTION_NAME;
  SubClass = "AlgorithmOperation";
  EncodeDecodeClass = NameTag;
} 
/*F DataMechanismGraphReductionClass(data) . . . . . . . . . . . . . . . . .  copy constructor
**
**  DESCRIPTION
**     data: The class to be copied
**
**  REMARKS
**
*/
DataMechanismGraphReductionClass::DataMechanismGraphReductionClass(const DataMechanismGraphReductionClass& data)
  : DataAlgorithmOperationClass(data)
{
} 
 
/*F DataMechanismGraphReductionClass(id,name,descr)  . . . . . . . . . . . . . . . constructor
**
**  DESCRIPTION
**    id: The ID of the object class
**    name: The name of the object class
**    descr: A text description of the object
**
**
**  REMARKS
**
*/
DataMechanismGraphReductionClass::DataMechanismGraphReductionClass(const int id, 
				 const String& name,
				 const String& descr)
  : DataAlgorithmOperationClass(id,name,descr)
{
  SubClass = "AlgorithmOperation";
  EncodeDecodeClass = "MechanismGraphReduction";
}
 
/*F out1 = print(out) . . . . . . . . . . . . . . . . . . . . DataMechanismGraphReductionClass
**
**  DESCRIPTION
**    out1,out: The output buffer
**
**  REMARKS
**
*/
ostream& DataMechanismGraphReductionClass::print(ostream& out) const
{
  DataAlgorithmOperationClass::print(out);
  //PointerPrint(out,"  The Class: "," No Class Defined ",Class);
  // the rest
       
       return out;
}
 
/*F in1 = Read(in)  . . . . . . . . . . . . . . . . . . . . . DataMechanismGraphReductionClass
**
**  DESCRIPTION
**    in,in1: The input buffer
**
**    This reads in the rest of the information (after the type
**    has been determined from the first line.  For the
**    base DataMechanismGraphReductionClass, there is no further information.
**
**  REMARKS
**
*/
bool DataMechanismGraphReductionClass::Read(istream& in, DataSetOfObjectsClass &set)
{
  bool result = DataAlgorithmOperationClass::Read(in,set);
  //result = result && PointerClassRead(in,(DataObjectClass *&) Class,
  //COREOBJECTS_BASE_NAME,
  //set," No Class ");
  return result;
}
 
/*F CopyClone(objc) . . . . . . . . . . . . . . . . . . . . . DataMechanismGraphReductionClass
**
**  DESCRIPTION
**    objc: The class to be copied
**
**  REMARKS
**
*/
void DataMechanismGraphReductionClass::CopyClone(Identify *  objc)
{
  DataMechanismGraphReductionClass *objcfull = (DataMechanismGraphReductionClass *) objc;
  *this = *objcfull;
  //ParameterClass = (DataSetOfObjectsClass *) PointerClone(objcfull->ParameterClass);
}
/*F objc = Clone()  . . . . . . . . . . . . . . . . . . . . . DataMechanismGraphReductionClass
**
**  DESCRIPTION
**    objc: The object class that was created
**
**  REMARKS
**
*/
Identify * DataMechanismGraphReductionClass::Clone()
    {
      DataMechanismGraphReductionClass* id = new DataMechanismGraphReductionClass(*this);
      return (Identify *) id;
    }
/*F ans = EncodeThis(buffer)  . . . . . . . . . . . . . . . . DataMechanismGraphReductionClass
**
**  DESCRIPTION
**    buffer: The buffer
**    ans: true if successful
**
**  REMARKS
**
*/
bool DataMechanismGraphReductionClass::EncodeThis(CommBuffer& buffer)
{
  bool result = DataAlgorithmOperationClass::EncodeThis(buffer);
  //result = result && PointerEncode(buffer,Class);
  // result = result && Encode(buffer,------);

  return result;
}
/*F ans = DecodeThis(buffer)  . . . . . . . . . . . . . . . . DataMechanismGraphReductionClass
**
**  DESCRIPTION
**    buffer: The buffer
**    ans: true if successful
**
**  REMARKS
**
*/
bool DataMechanismGraphReductionClass::DecodeThis(CommBuffer& buffer)
{
  bool result = DataAlgorithmOperationClass::DecodeThis(buffer);
  //result = result && PointerDecode(buffer,(BaseDataObject *&) Class);
  //result = result && Decode(buffer,-----);

  return result;
}
/*F obj = BaseDataObjectExample() . . . . . . . . . . . . .  create an object
**
**  DESCRIPTION
**    obj: The created object
**
**    This function is used to create an empty instance of a object 
**    given the class.  This is used so that the virtual functions
**    of the object can be used.
**
**  REMARKS
**
*/
BaseDataObject * DataMechanismGraphReductionClass::BaseDataObjectExample()
{ 
  BaseDataObject *obj = new BaseDataMechanismGraphReduction();
  obj->SetType(Identification);
  return obj;
}
/*F ans = TopDecode(buffer,obj) . . . . . . . . . . . . . . . DataMechanismGraphReductionClass
**
**  DESCRIPTION
**    buffer: The buffer 
**    obj: The object
**    ans: True if successful
**
**  REMARKS
**
*/
bool TopDecode(CommBuffer& buffer, DataMechanismGraphReductionClass*& obj)
     {
     obj = new DataMechanismGraphReductionClass;
     return obj->DecodeThis(buffer);
     }
/*F ans = TopDecode(buffer,obj) . . . . . . . . . . . . . . . BaseDataMechanismGraphReduction
**
**  DESCRIPTION
**    buffer: The buffer 
**    obj: The object
**    ans: True if successful
**
**  REMARKS
**
*/
bool TopDecode(CommBuffer& buffer, BaseDataMechanismGraphReduction*& obj)
     {
     obj = new BaseDataMechanismGraphReduction;
     return obj->DecodeThis(buffer);
     }

/*S RxnDataFindMechanismPaths
 */
RxnDataFindMechanismPaths::RxnDataFindMechanismPaths()
  : MechanismInstanceNameS("Mechanism"),
    StartTypeS("StartType"),
    StartNodeS("StartNode"),
    PathTypeS("PathType"),
    MaxIterationsS("MaxIterations"),
    MaxPathsS("MaxPaths"),
    MaxSpeciesBranchS("MaxSpeciesBranch"),
    ExcludeSpeciesS("ExcludeSpecies"),
    Instance(NULL),
    Mechanism(NULL),
    StartType("Molecule"),
    StartNode(""),
    PathType("ForwardPaths"),
    MaxIterations(8),
    MaxPaths(500),
    MaxSpeciesBranch(10),
    ExcludeSpecies(NULL),
    includeReverse(false)
{
  Identification = MECHANISMGRAPH_FINDPATHS_ID;
  NameTag = MECHANISMGRAPH_FINDPATHS_NAME;
  SetType(Identification);
  String name("Object.");
  name.AppendToEnd(NameTag);
  EncodeDecodeClass = name;
}

RxnDataFindMechanismPaths::RxnDataFindMechanismPaths(const RxnDataFindMechanismPaths& data)
  : BaseDataAlgorithmOperation(data),
    MechanismInstanceNameS(data.MechanismInstanceNameS),
    StartTypeS(data.StartTypeS),
    StartNodeS(data.StartNodeS),
    PathTypeS(data.PathTypeS),
    MaxIterationsS(data.MaxIterationsS),
    MaxPathsS(data.MaxPathsS),
    MaxSpeciesBranchS(data.MaxSpeciesBranchS),
    ExcludeSpeciesS(data.ExcludeSpeciesS),
    Instance(NULL),
    Mechanism(NULL),
    StartType(data.StartType),
    StartNode(data.StartNode),
    PathType(data.PathType),
    MaxIterations(data.MaxIterations),
    MaxPaths(data.MaxPaths),
    MaxSpeciesBranch(data.MaxSpeciesBranch),
    ExcludeSpecies(NULL),
    includeReverse(data.includeReverse)
{
}

bool RxnDataFindMechanismPaths::Read(istream& in, DataObjectClass* objc)
{
  StreamObjectInput str(in,' ');
  NameTag = str.ReadNext();
  return Read(in,objc,NameTag);
}

bool RxnDataFindMechanismPaths::Read(istream& in, DataObjectClass* objc, const String& name)
{
  return BaseDataAlgorithmOperation::Read(in,objc,name);
}

ostream& RxnDataFindMechanismPaths::print(ostream& out) const
{
  BaseDataAlgorithmOperation::print(out);
  out << "Mechanism Parameter:       " << MechanismInstanceNameS << endl;
  out << "StartType Parameter:       " << StartTypeS << endl;
  out << "StartNode Parameter:       " << StartNodeS << endl;
  out << "PathType Parameter:        " << PathTypeS << endl;
  out << "MaxIterations Parameter:   " << MaxIterationsS << endl;
  out << "MaxPaths Parameter:        " << MaxPathsS << endl;
  out << "MaxSpeciesBranch Parameter:" << MaxSpeciesBranchS << endl;
  out << "ExcludeSpecies Parameter:  " << ExcludeSpeciesS << endl;
  return out;
}

Identify * RxnDataFindMechanismPaths::Clone()
{
  RxnDataFindMechanismPaths *obj = new RxnDataFindMechanismPaths(*this);
  return obj;
}

void RxnDataFindMechanismPaths::CopyClone(Identify * obj)
{
  RxnDataFindMechanismPaths *objfull = (RxnDataFindMechanismPaths *) obj;
  *this = *objfull;
}

bool RxnDataFindMechanismPaths::EncodeThis(CommBuffer& buffer)
{
  bool result = BaseDataAlgorithmOperation::EncodeThis(buffer);
  result = result && Encode(buffer,MechanismInstanceNameS);
  result = result && Encode(buffer,StartTypeS);
  result = result && Encode(buffer,StartNodeS);
  result = result && Encode(buffer,PathTypeS);
  result = result && Encode(buffer,MaxIterationsS);
  result = result && Encode(buffer,MaxPathsS);
  result = result && Encode(buffer,MaxSpeciesBranchS);
  result = result && Encode(buffer,ExcludeSpeciesS);
  return result;
}

bool RxnDataFindMechanismPaths::DecodeThis(CommBuffer& buffer)
{
  bool result = BaseDataAlgorithmOperation::DecodeThis(buffer);
  result = result && Decode(buffer,MechanismInstanceNameS);
  result = result && Decode(buffer,StartTypeS);
  result = result && Decode(buffer,StartNodeS);
  result = result && Decode(buffer,PathTypeS);
  result = result && Decode(buffer,MaxIterationsS);
  result = result && Decode(buffer,MaxPathsS);
  result = result && Decode(buffer,MaxSpeciesBranchS);
  result = result && Decode(buffer,ExcludeSpeciesS);
  return result;
}

bool RxnDataFindMechanismPaths::SetUpAlgorithms(BaseDataSetOfInstances *instances,
						DataSetOfInstancesClass *instancesclass,
						BaseDataAlgorithmRun *run,
						DataAlgorithmRunClass *runclass)
{
  return true;
}

bool RxnDataFindMechanismPaths::CheckInput(BaseDataSetOfInstances *instances,
					   DataSetOfInstancesClass *instancesclass,
					   BaseDataAlgorithmRun *run,
					   DataAlgorithmRunClass *runclass)
{
  bool result = true;
  result = result && CheckInputVariable(MechanismInstanceNameS,"Mechanism Instance Name",run);
  result = result && CheckInputVariable(StartTypeS,"Start Node Type (Molecule or Reaction)",run);
  result = result && CheckInputVariable(StartNodeS,"Start Molecule or Reaction Name",run);
  result = result && CheckInputVariable(PathTypeS,"Path Search Type (ForwardPaths, FullPaths, OnlyCycles, AllPaths)",run);
  result = result && CheckInputVariable(MaxIterationsS,"Max Iterations",run);
  result = result && CheckInputVariable(MaxPathsS,"Max Paths Safety Cap",run);
  result = result && CheckInputVariable(MaxSpeciesBranchS,"Max Species Branch Threshold",run);
  result = result && CheckInputVariable(ExcludeSpeciesS,"Exclude Species List (Do Not Branch Further)",run);
  return result;
}

bool RxnDataFindMechanismPaths::SetUpInput(BaseDataSetOfInstances *instances,
					   DataSetOfInstancesClass *instancesclass,
					   BaseDataAlgorithmRun *run,
					   DataAlgorithmRunClass *runclass)
{
  bool result = true;
  BaseDataString *mechNameObj = (BaseDataString *) run->ParameterValue(MechanismInstanceNameS);
  BaseDataString *startTypeObj = (BaseDataString *) run->ParameterValue(StartTypeS);
  BaseDataString *startNodeObj = (BaseDataString *) run->ParameterValue(StartNodeS);
  BaseDataString *pathTypeObj = (BaseDataString *) run->ParameterValue(PathTypeS);
  BaseDataInteger *maxIterObj = (BaseDataInteger *) run->ParameterValue(MaxIterationsS);
  BaseDataInteger *maxPathsObj = (BaseDataInteger *) run->ParameterValue(MaxPathsS);
  BaseDataInteger *maxBranchObj = (BaseDataInteger *) run->ParameterValue(MaxSpeciesBranchS);
  ExcludeSpecies = (BaseDataKeyWords *) run->ParameterValue(ExcludeSpeciesS);

  StartType = startTypeObj ? startTypeObj->getString() : String("Molecule");
  StartNode = startNodeObj ? startNodeObj->getString() : String("");
  PathType = pathTypeObj ? pathTypeObj->getString() : String("ForwardPaths");
  MaxIterations = maxIterObj ? maxIterObj->GetValue() : 8;
  MaxPaths = maxPathsObj ? maxPathsObj->GetValue() : 500;
  MaxSpeciesBranch = maxBranchObj ? maxBranchObj->GetValue() : 10;
  includeReverse = run->AlgorithmSummary.KeyWordInList("IncludeReverse");

  String mechName = mechNameObj ? mechNameObj->getString() : String("");
  std::string pathTypeStr(PathType.c_str());
  if(pathTypeStr == "ListMechanisms") {
    Instance = NULL;
    Mechanism = NULL;
    return true;
  }

  if(instances->InstanceInSet(mechName)) {
    Instance = instances->GetInstance(mechName);
    if(Instance->IsInList("Mechanism")) {
      Mechanism = (RxnDataMechanism *) Instance->GetObject("Mechanism");
    } else {
      cerr << "FindMechanismPaths: 'Mechanism' object not found in instance '" << mechName << "'" << endl;
      result = false;
    }
  } else {
    cerr << "FindMechanismPaths: Instance '" << mechName << "' not found in project state" << endl;
    result = false;
  }
  return result;
}

struct MechPathParsedRxnEntry {
  std::string name;
  std::vector<std::string> reactants;
  std::vector<std::string> products;
  bool hasReverse;
};

// Parse carbon atom count from CHEMKIN NASA-7 line-1 atomic makeup field
// (characters 25-44, Fortran format 4(2A1,I3): 4 slots of 2-char symbol + 3-char int count).
// Returns 0 if 'C' is not listed in any slot.
static int ParseChemkinFormulaCarbons(const std::string& formula20)
{
  int carbons = 0;
  for(int slot = 0; slot < 4; ++slot) {
    size_t start = static_cast<size_t>(slot * 5);
    if(start >= formula20.size()) break;
    std::string symRaw = formula20.substr(start, 2);
    std::string sym = "";
    for(size_t k = 0; k < symRaw.size(); ++k) {
      char ch = symRaw[k];
      if(ch != ' ' && ch != '\t' && ch != '\0') {
	if(ch >= 'a' && ch <= 'z') ch = static_cast<char>(ch - 'a' + 'A');
	sym.push_back(ch);
      }
    }
    if(sym == "C" && start + 2 < formula20.size()) {
      std::string cntRaw = formula20.substr(start + 2, 3);
      int cnt = atoi(cntRaw.c_str());
      if(cnt > 0) carbons += cnt;
    }
  }
  return carbons;
}

bool RxnDataFindMechanismPaths::Calculate(BaseDataSetOfInstances *instances,
					  DataSetOfInstancesClass *instancesclass,
					  BaseDataAlgorithmRun *run,
					  DataAlgorithmRunClass *runclass)
{
  std::string pathTypeStr(PathType.c_str());

  // Mode 0: ListMechanisms — enumerate all instances in the project that hold a RxnDataMechanism
  if(pathTypeStr == "ListMechanisms") {
    cout << "=== PROJECT MECHANISMS ===" << endl;
    ObjectList<String> instNames = instances->ListOfInstanceNames();
    for(ObjectList<String>::iterator it = instNames.begin(); it != instNames.end(); ++it) {
      BaseDataInstance *inst = instances->GetInstance(*it);
      if(inst && inst->IsInList("Mechanism")) {
	RxnDataMechanism *m = (RxnDataMechanism *) inst->GetObject("Mechanism");
	int nMols = m ? m->getMoleculeNames().GetKeyWords().size() : 0;
	int nRxns = m ? m->getReactionNames().GetKeyWords().size() : 0;
	cout << *it << "\t" << nMols << "\t" << nRxns << endl;
      }
    }
    cout << "=== END PROJECT MECHANISMS ===" << endl;
    return true;
  }

  if(!Mechanism || !Instance) return false;

  unsigned int mechtype = Mechanism->GetType();
  RxnMechanismClass *mechclass =
    (RxnMechanismClass *) instancesclass->PointerToAllowedClasses()->GetObjectClass(mechtype);

  // Build set of explicitly excluded species (reachable as terminal nodes, but NOT branched further)
  std::set<std::string> excludeSet;
  if(ExcludeSpecies != NULL) {
    ObjectList<String> exList = ExcludeSpecies->GetKeyWords();
    for(ObjectList<String>::iterator it = exList.begin(); it != exList.end(); ++it) {
      std::string s(it->c_str());
      if(!s.empty()) excludeSet.insert(s);
    }
  }

  std::string startTypeStr(StartType.c_str());
  std::string startNodeStr(StartNode.c_str());
  bool isStartMolecule = (startTypeStr != "Reaction");

  // Collect all molecules and resolved reactions from RxnDataMechanism
  std::set<std::string> allMolecules;
  ObjectList<String> molNames = Mechanism->getMoleculeNames().GetKeyWords();
  for(ObjectList<String>::iterator it = molNames.begin(); it != molNames.end(); ++it) {
    std::string m(it->c_str());
    if(!m.empty()) allMolecules.insert(m);
  }

  std::vector<MechPathParsedRxnEntry> rxnEntries;
  ObjectList<String> rxnNames = Mechanism->getReactionNames().GetKeyWords();
  for(ObjectList<String>::iterator it = rxnNames.begin(); it != rxnNames.end(); ++it) {
    RxnDataReactionSummary *summary = (RxnDataReactionSummary *) Mechanism->getReactionSummary(*it);
    if(!summary) continue;
    RxnDataReaction *rxn = Mechanism->getReaction(summary->getReactionName(),
						  mechclass->getReactionClass(),
						  instances,
						  instancesclass);
    if(!rxn) continue;

    MechPathParsedRxnEntry entry;
    entry.name = std::string(rxn->NameTag.c_str());
    entry.hasReverse = false;

    ObjectListString reactants = rxn->getReactantNames().GetKeyWords();
    for(ObjectList<String>::iterator rit = reactants.begin(); rit != reactants.end(); ++rit) {
      std::string s(rit->c_str());
      if(!s.empty()) {
	entry.reactants.push_back(s);
	allMolecules.insert(s);
      }
    }

    ObjectListString products = rxn->getProductNames().GetKeyWords();
    for(ObjectList<String>::iterator pit = products.begin(); pit != products.end(); ++pit) {
      std::string s(pit->c_str());
      if(!s.empty()) {
	entry.products.push_back(s);
	allMolecules.insert(s);
      }
    }

    if(includeReverse && rxn->IsInList("Reverse")) {
      RxnDataReactionRates *rate = (RxnDataReactionRates *) rxn->GetObject("Reverse");
      if(rate) {
	RxnReactionRatesClass *rclass = (RxnReactionRatesClass *)
	  instancesclass->PointerToAllowedClasses()->GetObjectClass(rate->GetType());
	if(rclass && rate->getArrheniusValue(rclass) != 0.0) {
	  entry.hasReverse = true;
	}
      }
    }

    rxnEntries.push_back(entry);
  }

  // Pass 1: Compute per-species reaction branching count for MaxSpeciesBranch hub pruning
  std::map<std::string, int> speciesBranchCount;
  for(std::set<std::string>::const_iterator mit = allMolecules.begin(); mit != allMolecules.end(); ++mit) {
    speciesBranchCount[*mit] = 0;
  }
  for(size_t i = 0; i < rxnEntries.size(); ++i) {
    std::set<std::string> touched;
    for(size_t r = 0; r < rxnEntries[i].reactants.size(); ++r) {
      touched.insert(rxnEntries[i].reactants[r]);
    }
    for(size_t p = 0; p < rxnEntries[i].products.size(); ++p) {
      touched.insert(rxnEntries[i].products[p]);
    }
    for(std::set<std::string>::const_iterator tit = touched.begin(); tit != touched.end(); ++tit) {
      speciesBranchCount[*tit] += 1;
    }
  }

  std::set<std::string> highBranchSet;
  if(MaxSpeciesBranch > 0) {
    for(std::map<std::string, int>::const_iterator bit = speciesBranchCount.begin();
	bit != speciesBranchCount.end(); ++bit) {
      if(bit->second > MaxSpeciesBranch) {
	// Never eliminate the explicit StartNode itself
	if(isStartMolecule && bit->first == startNodeStr) continue;
	highBranchSet.insert(bit->first);
      }
    }
  }

  // Mode 1: Inspect — return all molecules (with branch degrees, exact carbon counts, and CHEMKIN names) and reactions
  if(pathTypeStr == "Inspect") {
    RxnSimpleMoleculeClass *molClass = mechclass ? mechclass->getMoleculeClass() : NULL;
    String chemkinNameKey("ChemkinName");

    cout << "=== MECHANISM INSPECT ===" << endl;
    cout << "Mechanism: " << Instance->NameTag << endl;
    cout << "TotalMolecules: " << allMolecules.size() << endl;
    cout << "TotalReactions: " << rxnEntries.size() << endl;
    cout << "=== MECHANISM MOLECULES ===" << endl;
    for(std::map<std::string, int>::const_iterator bit = speciesBranchCount.begin();
	bit != speciesBranchCount.end(); ++bit) {
      int carbonCount = -1;
      std::string chemkinStr = "";

      if(molClass != NULL) {
	String molNameS(bit->first.c_str());
	RxnDataSimpleMolecule *mol = Mechanism->getMolecule(molNameS, molClass, instances, instancesclass);
	if(mol != NULL) {
	  BaseDataString *cnObj = (BaseDataString *) mol->RetrieveProperty(chemkinNameKey);
	  if(cnObj != NULL) {
	    chemkinStr = std::string(cnObj->getString().c_str());
	  }

	  // Priority 1: Parse CHEMKIN NASA-7 line-1 atomic makeup (AtSymbAndFormula, cols 25-44, 4(2A1,I3))
	  RxnDataThermoProperty *thermoBase =
	    Mechanism->getThermoValueForMolecule(molNameS, molClass, instances, instancesclass);
	  if(thermoBase == NULL) {
	    String molChemkinKey("MoleculeChemkin");
	    thermoBase = (RxnDataThermoProperty *) mol->RetrieveProperty(molChemkinKey);
	  }
	  if(thermoBase != NULL) {
	    RxnDataChemkinThermo *chemThermo = dynamic_cast<RxnDataChemkinThermo *>(thermoBase);
	    if(chemThermo != NULL) {
	      std::string formulaStr(chemThermo->AtSymbAndFormula.c_str());
	      if(!formulaStr.empty()) {
		carbonCount = ParseChemkinFormulaCarbons(formulaStr);
	      }
	      if(chemkinStr.empty()) {
		chemkinStr = std::string(chemThermo->SpeciesName.c_str());
	      }
	    }
	  }

	  // Priority 2: Fall back to molecular graph atom nodes (AtomicNumber == 6)
	  if(carbonCount < 0) {
	    BaseDataSetOfObjects *atoms = mol->getNodes();
	    if(atoms != NULL) {
	      carbonCount = 0;
	      ObjectList<String> atomNames = atoms->ListOfObjectNames();
	      for(ObjectList<String>::iterator ait = atomNames.begin(); ait != atomNames.end(); ++ait) {
		RxnDataMoleculeAtom *atom = (RxnDataMoleculeAtom *) mol->getNode(*ait);
		if(atom != NULL) {
		  RxnDataBasicAtomData *adata = atom->getBasicAtomData();
		  if(adata != NULL && adata->AtomicNumber == 6) {
		    carbonCount++;
		  }
		}
	      }
	    }
	  }
	}
      }

      cout << bit->first << "\t" << bit->second << "\t" << carbonCount << "\t" << chemkinStr << endl;
    }
    cout << "=== MECHANISM REACTIONS ===" << endl;
    for(size_t i = 0; i < rxnEntries.size(); ++i) {
      const MechPathParsedRxnEntry& rxn = rxnEntries[i];
      cout << rxn.name << "\t";
      for(size_t r = 0; r < rxn.reactants.size(); ++r) {
	if(r > 0) cout << " + ";
	cout << rxn.reactants[r];
      }
      cout << " = ";
      for(size_t p = 0; p < rxn.products.size(); ++p) {
	if(p > 0) cout << " + ";
	cout << rxn.products[p];
      }
      cout << "\t" << (rxn.hasReverse ? "reversible" : "forward") << endl;
    }
    cout << "=== END MECHANISM INSPECT ===" << endl;
    return true;
  }

  // Pass 2: Build bipartite directed Graph<Identify, Identify>
  // - HighBranchSpecies: all branches to/from these species are eliminated;
  //   reactions whose products are all in HighBranchSpecies are skipped so no dangling reaction-ending paths form.
  // - ExcludeSpecies: incoming edges kept (reachable as terminal nodes), outgoing edges skipped (not branched further).
  // Track which molecules genuinely act as reactants in at least one reaction in the full mechanism
  // (used in Pass 4 so depth-limited or high-branch-pruned intermediates are never misclassified as dead ends).
  std::set<std::string> molHasOutRxn;
  for(size_t i = 0; i < rxnEntries.size(); ++i) {
    const MechPathParsedRxnEntry& rxn = rxnEntries[i];
    for(size_t r = 0; r < rxn.reactants.size(); ++r) {
      molHasOutRxn.insert(rxn.reactants[r]);
    }
    if(rxn.hasReverse) {
      for(size_t p = 0; p < rxn.products.size(); ++p) {
	molHasOutRxn.insert(rxn.products[p]);
      }
    }
  }

  Graph<Identify, Identify> mechGraph;
  int molNodesAdded = 0;
  int rxnNodesAdded = 0;
  int edgeCount = 0;

  for(std::set<std::string>::const_iterator mit = allMolecules.begin(); mit != allMolecules.end(); ++mit) {
    if(highBranchSet.count(*mit)) continue;
    String mName(mit->c_str());
    Identify molId(MECHANISMGRAPH_MOLECULE_NODE_ID, mName);
    mechGraph.AddNodeToGraph(molId, molId);
    molNodesAdded++;
  }

  for(size_t i = 0; i < rxnEntries.size(); ++i) {
    const MechPathParsedRxnEntry& rxn = rxnEntries[i];
    bool hasSurvivingFwdProduct = false;
    for(size_t p = 0; p < rxn.products.size(); ++p) {
      if(!highBranchSet.count(rxn.products[p])) {
	hasSurvivingFwdProduct = true;
	break;
      }
    }
    if(hasSurvivingFwdProduct) {
      String fwdName(rxn.name.c_str());
      Identify fwdRxnId(MECHANISMGRAPH_REACTION_NODE_ID, fwdName);
      mechGraph.AddNodeToGraph(fwdRxnId, fwdRxnId);
      rxnNodesAdded++;

      for(size_t r = 0; r < rxn.reactants.size(); ++r) {
	const std::string& rName = rxn.reactants[r];
	if(highBranchSet.count(rName)) continue;
	if(excludeSet.count(rName) && !(isStartMolecule && rName == startNodeStr)) continue;
	Identify rId(MECHANISMGRAPH_MOLECULE_NODE_ID, String(rName.c_str()));
	mechGraph.AddBondToGraph(rId, fwdRxnId);
	edgeCount++;
      }
      for(size_t p = 0; p < rxn.products.size(); ++p) {
	const std::string& pName = rxn.products[p];
	if(highBranchSet.count(pName)) continue;
	Identify pId(MECHANISMGRAPH_MOLECULE_NODE_ID, String(pName.c_str()));
	mechGraph.AddBondToGraph(fwdRxnId, pId);
	edgeCount++;
      }
    }

    if(rxn.hasReverse) {
      bool hasSurvivingRevProduct = false;
      for(size_t r = 0; r < rxn.reactants.size(); ++r) {
	if(!highBranchSet.count(rxn.reactants[r])) {
	  hasSurvivingRevProduct = true;
	  break;
	}
      }
      if(hasSurvivingRevProduct) {
	std::string revLabel = std::string("Rev:") + rxn.name;
	Identify revRxnId(MECHANISMGRAPH_REACTION_NODE_ID, String(revLabel.c_str()));
	mechGraph.AddNodeToGraph(revRxnId, revRxnId);
	rxnNodesAdded++;

	for(size_t p = 0; p < rxn.products.size(); ++p) {
	  const std::string& pName = rxn.products[p];
	  if(highBranchSet.count(pName)) continue;
	  if(excludeSet.count(pName) && !(isStartMolecule && pName == startNodeStr)) continue;
	  Identify pId(MECHANISMGRAPH_MOLECULE_NODE_ID, String(pName.c_str()));
	  mechGraph.AddBondToGraph(pId, revRxnId);
	  edgeCount++;
	}
	for(size_t r = 0; r < rxn.reactants.size(); ++r) {
	  const std::string& rName = rxn.reactants[r];
	  if(highBranchSet.count(rName)) continue;
	  Identify rId(MECHANISMGRAPH_MOLECULE_NODE_ID, String(rName.c_str()));
	  mechGraph.AddBondToGraph(revRxnId, rId);
	  edgeCount++;
	}
      }
    }
  }

  // Pass 3: Resolve StartNode and execute FindPathsInGraph<Identify, Identify>
  int startCode = isStartMolecule ? MECHANISMGRAPH_MOLECULE_NODE_ID : MECHANISMGRAPH_REACTION_NODE_ID;
  if(!isStartMolecule && startNodeStr.rfind("For:", 0) == 0) {
    startNodeStr = startNodeStr.substr(4);
  }
  Identify startId(startCode, String(startNodeStr.c_str()));
  GraphNode<Identify, Identify> checkNode = mechGraph.FindGraphNode(startId);
  if(!(checkNode.GetKey() == startId)) {
    cerr << "FindMechanismPaths: Start node '" << startNodeStr << "' (" << startTypeStr
	 << ") was not found in mechanism '" << Instance->NameTag << "'" << endl;
    return false;
  }

  // MaxIterations specifies maximum path depth in reaction steps (-1 = unlimited):
  //   Molecule start: 1 reaction step = M0 -> R1 -> M1 (2*d + 1 bipartite nodes)
  //   Reaction start: 1 reaction step = R1 -> M1       (2*d     bipartite nodes)
  // MaxNumberOfIterations guards total BFS queue pops so dense graphs cannot hang.
  int maxPathNodes = -1;
  if(MaxIterations > 0) {
    maxPathNodes = isStartMolecule ? (2 * MaxIterations + 1) : (2 * MaxIterations);
  }
  const int maxQueueExpansions = 50000;
  PathSearchConditions cond(true, true, maxQueueExpansions, true, true, MaxPaths, maxPathNodes);
  if(pathTypeStr == "AllPaths") {
    // IncludeParents=true, IncludeIncompletePaths=true, Cycles=true, Paths=true
  } else if(pathTypeStr == "FullPaths") {
    cond.IncludeIncompletePaths = false;
  } else if(pathTypeStr == "OnlyCycles") {
    cond.IncludeIncompletePaths = false;
    cond.Paths = false;
  } else if(pathTypeStr == "ForwardPaths") {
    cond.IncludeIncompletePaths = false;
    cond.IncludeParents = false;
  } else {
    cerr << "FindMechanismPaths: Illegal PathType '" << pathTypeStr
	 << "'. Expected AllPaths, FullPaths, OnlyCycles, or ForwardPaths." << endl;
    return false;
  }

  FindPathsInGraph<Identify, Identify> pathSearch(startId, mechGraph, cond);
  bool truncated = (pathSearch.NotFinished.size() > 0);

  // Pass 4: End-of-Path Molecules analysis
  // Only paths actually terminating on a MOLECULE node contribute to EndOfPathMolecules.
  // FilteredEndOfPathMolecules holds genuine dead-end terminal products (not in ExcludeSpecies,
  // not in HighBranchSpecies, and having ZERO outgoing reactions in the mechanism).
  std::set<std::string> endOfPathMolecules;
  std::set<std::string> filteredEndOfPathMolecules;
  for(ObjectList<PathsSearchNode<Identify> >::iterator pit = pathSearch.Done.begin();
      pit != pathSearch.Done.end(); ++pit) {
    if(pit->Path.size() == 0) continue;
    const Identify& tail = pit->Path.back();
    if(tail.Identification != MECHANISMGRAPH_MOLECULE_NODE_ID) continue;
    std::string lastMol(tail.NameTag.c_str());
    if(!lastMol.empty()) {
      endOfPathMolecules.insert(lastMol);
      if(!excludeSet.count(lastMol) && !highBranchSet.count(lastMol) && !molHasOutRxn.count(lastMol)) {
	filteredEndOfPathMolecules.insert(lastMol);
      }
    }
  }

  // Pass 5: Persist HighBranchSpecies, EndOfPathMolecules, and FilteredEndOfPathMolecules onto Instance
  BaseDataKeyWords *highBranchProp = new BaseDataKeyWords();
  highBranchProp->NameTag = "HighBranchSpecies";
  for(std::set<std::string>::const_iterator it = highBranchSet.begin(); it != highBranchSet.end(); ++it) {
    highBranchProp->AddKeyWord(String(it->c_str()));
  }
  Instance->AddObject(highBranchProp);
  delete highBranchProp;

  BaseDataKeyWords *endMolsProp = new BaseDataKeyWords();
  endMolsProp->NameTag = "EndOfPathMolecules";
  for(std::set<std::string>::const_iterator it = endOfPathMolecules.begin(); it != endOfPathMolecules.end(); ++it) {
    endMolsProp->AddKeyWord(String(it->c_str()));
  }
  Instance->AddObject(endMolsProp);
  delete endMolsProp;

  BaseDataKeyWords *filteredEndMolsProp = new BaseDataKeyWords();
  filteredEndMolsProp->NameTag = "FilteredEndOfPathMolecules";
  for(std::set<std::string>::const_iterator it = filteredEndOfPathMolecules.begin(); it != filteredEndOfPathMolecules.end(); ++it) {
    filteredEndMolsProp->AddKeyWord(String(it->c_str()));
  }
  Instance->AddObject(filteredEndMolsProp);
  delete filteredEndMolsProp;

  // Emit structured, machine-parseable output
  cout << "=== MECHANISM PATHS SUMMARY ===" << endl;
  cout << "Mechanism: " << Instance->NameTag << endl;
  cout << "StartType: " << startTypeStr << endl;
  cout << "StartNode: " << startNodeStr << endl;
  cout << "PathType: " << pathTypeStr << endl;
  cout << "IncludeReverse: " << (includeReverse ? "true" : "false") << endl;
  cout << "MaxIterations: " << MaxIterations << endl;
  cout << "MaxPaths: " << MaxPaths << endl;
  cout << "MaxSpeciesBranch: " << MaxSpeciesBranch << endl;
  cout << "TotalMolecules: " << allMolecules.size() << endl;
  cout << "TotalReactions: " << rxnEntries.size() << endl;
  cout << "GraphMoleculeNodes: " << molNodesAdded << endl;
  cout << "GraphReactionNodes: " << rxnNodesAdded << endl;
  cout << "GraphEdges: " << edgeCount << endl;
  cout << "HighBranchSpeciesCount: " << highBranchSet.size() << endl;
  cout << "ExcludedSpeciesCount: " << excludeSet.size() << endl;
  cout << "StraightPathCount: " << pathSearch.Done.size() << endl;
  cout << "CycleCount: " << pathSearch.Cycle.size() << endl;
  cout << "EndOfPathMoleculeCount: " << endOfPathMolecules.size() << endl;
  cout << "FilteredEndOfPathMoleculeCount: " << filteredEndOfPathMolecules.size() << endl;
  cout << "Truncated: " << (truncated ? "true" : "false") << endl;

  cout << "=== HIGH BRANCH SPECIES ===" << endl;
  for(std::set<std::string>::const_iterator it = highBranchSet.begin(); it != highBranchSet.end(); ++it) {
    cout << *it << "\t" << speciesBranchCount[*it] << endl;
  }

  cout << "=== EXCLUDED SPECIES ===" << endl;
  for(std::set<std::string>::const_iterator it = excludeSet.begin(); it != excludeSet.end(); ++it) {
    cout << *it << endl;
  }

  cout << "=== END OF PATH MOLECULES ===" << endl;
  for(std::set<std::string>::const_iterator it = endOfPathMolecules.begin(); it != endOfPathMolecules.end(); ++it) {
    const char *molStatus = "terminal";
    if(excludeSet.count(*it)) {
      molStatus = "excluded";
    } else if(molHasOutRxn.count(*it)) {
      molStatus = "depth-limit";
    }
    cout << *it << "\t" << molStatus << endl;
  }

  cout << "=== FILTERED END OF PATH MOLECULES ===" << endl;
  for(std::set<std::string>::const_iterator it = filteredEndOfPathMolecules.begin(); it != filteredEndOfPathMolecules.end(); ++it) {
    cout << *it << endl;
  }

  cout << "=== STRAIGHT PATHS ===" << endl;
  for(ObjectList<PathsSearchNode<Identify> >::iterator pit = pathSearch.Done.begin();
      pit != pathSearch.Done.end(); ++pit) {
    bool first = true;
    for(ObjectList<Identify>::iterator nit = pit->Path.begin(); nit != pit->Path.end(); ++nit) {
      if(!first) cout << " -> ";
      first = false;
      cout << (nit->Identification == MECHANISMGRAPH_REACTION_NODE_ID ? "R:" : "M:")
	   << nit->NameTag;
    }
    cout << endl;
  }

  cout << "=== CYCLES ===" << endl;
  for(ObjectList<PathsSearchNode<Identify> >::iterator cit = pathSearch.Cycle.begin();
      cit != pathSearch.Cycle.end(); ++cit) {
    bool first = true;
    for(ObjectList<Identify>::iterator nit = cit->Path.begin(); nit != cit->Path.end(); ++nit) {
      if(!first) cout << " -> ";
      first = false;
      cout << (nit->Identification == MECHANISMGRAPH_REACTION_NODE_ID ? "R:" : "M:")
	   << nit->NameTag;
    }
    cout << endl;
  }
  cout << "=== END MECHANISM PATHS ===" << endl;

  return true;
}

bool RxnDataFindMechanismPaths::WriteOutputValues(BaseDataSetOfInstances *instances,
						  DataSetOfInstancesClass *instancesclass,
						  BaseDataAlgorithmRun *run,
						  DataAlgorithmRunClass *runclass)
{
  return true;
}

bool RxnDataFindMechanismPaths::ConcludeRun(BaseDataSetOfInstances *instances,
					    DataSetOfInstancesClass *instancesclass,
					    BaseDataAlgorithmRun *run,
					    DataAlgorithmRunClass *runclass)
{
  return true;
}

/*S RxnFindMechanismPathsClass
 */
RxnFindMechanismPathsClass::RxnFindMechanismPathsClass()
{
  Identification = MECHANISMGRAPH_FINDPATHS_ID;
  NameTag = MECHANISMGRAPH_FINDPATHS_NAME;
  SubClass = "AlgorithmOperation";
  EncodeDecodeClass = NameTag;
}

RxnFindMechanismPathsClass::RxnFindMechanismPathsClass(const RxnFindMechanismPathsClass& data)
  : DataAlgorithmOperationClass(data)
{
}

RxnFindMechanismPathsClass::RxnFindMechanismPathsClass(const int id,
						       const String& name,
						       const String& descr)
  : DataAlgorithmOperationClass(id,name,descr)
{
  SubClass = "AlgorithmOperation";
  EncodeDecodeClass = MECHANISMGRAPH_FINDPATHS_NAME;
}

ostream& RxnFindMechanismPathsClass::print(ostream& out) const
{
  DataAlgorithmOperationClass::print(out);
  return out;
}

bool RxnFindMechanismPathsClass::Read(istream& in, DataSetOfObjectsClass &set)
{
  return DataAlgorithmOperationClass::Read(in,set);
}

void RxnFindMechanismPathsClass::CopyClone(Identify * objc)
{
  RxnFindMechanismPathsClass *objcfull = (RxnFindMechanismPathsClass *) objc;
  *this = *objcfull;
}

Identify * RxnFindMechanismPathsClass::Clone()
{
  RxnFindMechanismPathsClass *id = new RxnFindMechanismPathsClass(*this);
  return (Identify *) id;
}

bool RxnFindMechanismPathsClass::EncodeThis(CommBuffer& buffer)
{
  return DataAlgorithmOperationClass::EncodeThis(buffer);
}

bool RxnFindMechanismPathsClass::DecodeThis(CommBuffer& buffer)
{
  return DataAlgorithmOperationClass::DecodeThis(buffer);
}

BaseDataObject * RxnFindMechanismPathsClass::BaseDataObjectExample()
{
  BaseDataObject *obj = new RxnDataFindMechanismPaths();
  obj->SetType(Identification);
  return obj;
}

bool TopDecode(CommBuffer& buffer, RxnFindMechanismPathsClass*& obj)
{
  obj = new RxnFindMechanismPathsClass;
  return obj->DecodeThis(buffer);
}

bool TopDecode(CommBuffer& buffer, RxnDataFindMechanismPaths*& obj)
{
  obj = new RxnDataFindMechanismPaths;
  return obj->DecodeThis(buffer);
}


/*S Utilities
 */
/*F InitializeMechanismGraphDecodeFunctions()  . . . . . . . . . . . . Reactions
**
**  DESCRIPTION
**    
**  REMARKS
**
*/
void InitialMechanismGraphDecodeFunctions()
{
  EncodeDecodeRegisterClass(RxnMechanismNodeClass,RxnDataMechanismNode,MECHANISMGRAPH_NODE_NAME);
  EncodeDecodeRegisterClass(RxnMechanismEdgeClass,RxnDataMechanismEdge,MECHANISMGRAPH_EDGE_NAME);
  EncodeDecodeRegisterClass(RxnMechanismGraphClass,RxnDataMechanismGraph,MECHANISMGRAPH_GRAPH_NAME);
  EncodeDecodeRegisterClass(RxnCreateMechanismGraphClass,RxnDataCreateMechanismGraph,MECHANISMGRAPH_CREATEGRAPH_NAME);
  EncodeDecodeRegisterClass(DataMechanismGraphReductionClass,BaseDataMechanismGraphReduction,MECHANISMGRAPH_REDUCTION_NAME);
  EncodeDecodeRegisterClass(RxnFindMechanismPathsClass,RxnDataFindMechanismPaths,MECHANISMGRAPH_FINDPATHS_NAME);
}
/*F AddMechanismGraphClasses(set) . . . . . . . . . . . .  EquilibriumConst
**
**  DESCRIPTION
**    set: The set of classes to add them to
**
**  REMARKS
**
*/
void AddMechanismGraphClasses(DataSetOfObjectsClass& set)
{
  String nodedescr("The Mechanism Node Class");
  RxnMechanismNodeClass nodeclass(MECHANISMGRAPH_NODE_ID,MECHANISMGRAPH_NODE_NAME,nodedescr);
  set.AddObjectClass(nodeclass);

  String edgedescr("The Mechanism Edge Class");
  RxnMechanismEdgeClass edgeclass(MECHANISMGRAPH_EDGE_ID,MECHANISMGRAPH_EDGE_NAME,edgedescr);
  set.AddObjectClass(edgeclass);

  String graphdescr("The Mechanism Graph Class");
  RxnMechanismGraphClass graphclass(MECHANISMGRAPH_GRAPH_ID,MECHANISMGRAPH_GRAPH_NAME,graphdescr);
  set.AddObjectClass(graphclass);

  String creategraphdescr("The Create Graph From Mechanism Algorithm Class");
  RxnCreateMechanismGraphClass creategraphclass(MECHANISMGRAPH_CREATEGRAPH_ID,MECHANISMGRAPH_CREATEGRAPH_NAME,creategraphdescr);
  set.AddObjectClass(creategraphclass);

  String reductiondescr("The Mechanism Graph Reduction Algorithm Class");
  DataMechanismGraphReductionClass reductionclass(MECHANISMGRAPH_REDUCTION_ID,MECHANISMGRAPH_REDUCTION_NAME,reductiondescr);
  set.AddObjectClass(reductionclass);

  String findpathsdescr("The Find Paths and Cycles in Bipartite Mechanism Graph Algorithm Class");
  RxnFindMechanismPathsClass findpathsclass(MECHANISMGRAPH_FINDPATHS_ID,MECHANISMGRAPH_FINDPATHS_NAME,findpathsdescr);
  set.AddObjectClass(findpathsclass);
}
