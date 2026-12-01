/*  FILE     GraphCycle.cc
**  PACKAGE  GraphCycle
**  AUTHOR   Edward S. Blurock
**
**  CONTENT
**    Exported functions for the "GraphCycle" package.
**
**  REFERENCES
**
**  COPYRIGHT (C) REACTION Project, Edward S. Blurock
*/

/*I  . . . INCLUDES  . . . . . . . . . . . . . . . . . . . . . . . . . . . .
*/
// clang-format off
#define TEMPLATE_INSTANTIATION
#include "BasisSystem.hh"
#include "Pairs.hh"
#include "Graph.hh"
#include "GraphCycle.hh"
// clang-format on

/*P  . . . EXPLICIT INSTANTIATIONS  . . . . . . . . . . . . . . . . . . . . .
*/
template class PathsSearchNode<int>;
template class FindPathsInGraph<int, int>;
template class DetermineNextNode<int, int>;
template ostream& operator<<(ostream&, const PathsSearchNode<int>&);
template bool operator==(const PathsSearchNode<int>&, const PathsSearchNode<int>&);
template bool operator<(const PathsSearchNode<int>&, const PathsSearchNode<int>&);
template bool Encode(CommBuffer&, PathsSearchNode<int>&);
template bool Decode(CommBuffer&, PathsSearchNode<int>&);

template class PathsSearchNode<Identify>;
template class FindPathsInGraph<Identify, Identify>;
template class DetermineNextNode<Identify, Identify>;
template ostream& operator<<(ostream&, const PathsSearchNode<Identify>&);
template bool operator==(const PathsSearchNode<Identify>&, const PathsSearchNode<Identify>&);
template bool operator<(const PathsSearchNode<Identify>&, const PathsSearchNode<Identify>&);
template bool Encode(CommBuffer&, PathsSearchNode<Identify>&);
template bool Decode(CommBuffer&, PathsSearchNode<Identify>&);
